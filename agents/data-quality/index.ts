import { and, eq, isNull, ne, or, sql } from "drizzle-orm";
import type { Ctx } from "@/lib/context";
import { schema as s } from "@/lib/db/client";
import { fold } from "@/lib/text";
import { compareListings, haversineM, type DedupeItem } from "@/services/dedupe";
import { normalizeListing, type NormalizedListing, type RawListing } from "@/services/extract";
import { loadMatcher } from "@/services/places";
import { recordPerformance } from "../property-search";

type Prop = typeof s.properties.$inferSelect;
const asItem = (p: Prop): DedupeItem => ({ ...p, phone: p.advertiserPhone });
const inOman = (lat: number, lng: number) => lat > 16 && lat < 26.8 && lng > 51.8 && lng < 60.2;

/** Turns raw adverts into properties: normalize, locate, compare with what we know, then save with history. */
export async function processRaw(ctx: Ctx, limit = 500) {
  const t = s.propertySourceRecords; const rows = await ctx.db.select().from(t).where(eq(t.processingStatus, "raw")).orderBy(t.firstSeenAt).limit(limit); const match = await loadMatcher(ctx.db); const out = { processed: 0, created: 0, updated: 0, merged: 0, possibleDuplicates: 0, priceChanges: 0, rejected: 0 };
  const budgets = await ctx.db.select({ max: sql<number>`coalesce(max(${s.projectSettings.negotiationCeilingOmr}),0)::float` }).from(s.projectSettings);
  for (const r of rows) { await ctx.checkCancelled(); const raw = r.raw as unknown as RawListing; const n = normalizeListing({ ...raw, title: r.rawTitle, description: r.rawDescription }, ctx.now());
    if (!n.title || !n.propertyType) { await ctx.db.update(t).set({ processingStatus: "rejected", processingNotes: "Could not tell what kind of commercial space this is" }).where(eq(t.id, r.id)); out.rejected++; continue; }
    const place = match(fold(`${raw.locationText ?? ""} ${n.title}`)) ?? match(n.locationText); const exact = raw.lat != null && raw.lng != null && inOman(raw.lat, raw.lng);
    const loc = { governorateId: place?.governorateId ?? null, wilayatId: place?.wilayatId ?? null, areaId: place?.areaId ?? null, lat: exact ? raw.lat! : (place?.lat ?? null), lng: exact ? raw.lng! : (place?.lng ?? null), coordAccuracy: exact ? "exact" : (place?.accuracy ?? "none") };
    if (place?.lat != null && exact && haversineM({ lat: raw.lat!, lng: raw.lng! }, { lat: place.lat, lng: place.lng! }) > 60_000) n.flags.push("location_conflict");
    const missing = [...n.missing, ...(loc.wilayatId ? [] : ["location"])]; out.processed++;
    const facts = { title: n.title, description: n.description, propertyType: n.propertyType, monthlyRentOmr: n.monthlyRentOmr, originalPrice: n.originalPrice, currency: n.currency, paymentPeriod: n.paymentPeriod, areaSqm: n.areaSqm, advertiserPhone: n.phone, advertiserName: n.advertiserName, advertiserType: n.advertiserType, publishedAt: n.publishedAt, features: n.features, flags: n.flags, missingFields: missing, ...loc };
    let property = r.propertyId ? (await ctx.db.select().from(s.properties).where(eq(s.properties.id, r.propertyId)))[0] : undefined; let possible: { id: string; score: number; reasons: string[] }[] = [];
    if (!property) { const found = await findMatches(ctx, facts as never); property = found.same; possible = found.possible; if (property) { out.merged++; await recordPerformance(ctx, r.sourceId, { duplicates: 1 }); } }
    let id: string;
    if (property) { id = property.id; if (await updateProperty(ctx, property, facts, r.id)) out.priceChanges++; out.updated++; }
    else { const [p] = await ctx.db.insert(s.properties).values({ ...facts, availability: "listed", firstDiscoveredAt: r.firstSeenAt, lastCheckedAt: r.lastSeenAt, createdAt: ctx.now() }).returning({ id: s.properties.id }); id = p.id; out.created++;
      await ctx.db.insert(s.propertyHistory).values({ propertyId: id, event: "discovered", sourceRecordId: r.id, createdAt: ctx.now() }); if (n.monthlyRentOmr != null) await ctx.db.insert(s.propertyPriceHistory).values({ propertyId: id, monthlyRentOmr: n.monthlyRentOmr, sourceRecordId: r.id, observedAt: r.firstSeenAt }); if (n.monthlyRentOmr != null && n.monthlyRentOmr <= budgets[0].max) await recordPerformance(ctx, r.sourceId, { relevantListings: 1 });
      for (const m of possible) { const [a, b] = [id, m.id].sort(); await ctx.db.insert(s.propertyMatchCandidates).values({ propertyAId: a, propertyBId: b, score: m.score, reasons: m.reasons }).onConflictDoNothing(); out.possibleDuplicates++; } }
    await saveClaims(ctx, id, n, r); for (const url of raw.images ?? []) await ctx.db.insert(s.propertyImages).values({ propertyId: id, url }).onConflictDoNothing();
    await ctx.db.update(t).set({ propertyId: id, processingStatus: "processed", processingNotes: null }).where(eq(t.id, r.id)); }
  await ctx.log(`Processed ${out.processed} adverts: ${out.created} new, ${out.merged} duplicates joined, ${out.possibleDuplicates} possible duplicates to review`, out); return out;
}
async function findMatches(ctx: Ctx, f: Prop) {
  const p = s.properties; const near = [f.advertiserPhone ? eq(p.advertiserPhone, f.advertiserPhone) : undefined, f.originalPrice != null && f.wilayatId ? and(eq(p.originalPrice, f.originalPrice), eq(p.wilayatId, f.wilayatId)) : undefined, sql`${p.title} % ${f.title}`].filter(Boolean);
  const rows = await ctx.db.select().from(p).where(and(isNull(p.deletedAt), or(...near))).limit(100); let same: Prop | undefined, best = 0; const possible: { id: string; score: number; reasons: string[] }[] = [];
  for (const x of rows) { const c = compareListings(asItem(f), asItem(x)); if (c.verdict === "same" && c.score > best) { same = x; best = c.score; } else if (c.verdict === "possible") possible.push({ id: x.id, score: c.score, reasons: c.reasons }); } return { same, possible: possible.sort((a, b) => b.score - a.score).slice(0, 5) };
}
/** Fills gaps and records changes. A user-verified value is never overwritten by an advert. */
async function updateProperty(ctx: Ctx, old: Prop, f: Partial<Prop> & Record<string, unknown>, recordId: string): Promise<boolean> {
  const verified = new Set((await ctx.db.select({ f: s.propertyVerifications.field }).from(s.propertyVerifications).where(eq(s.propertyVerifications.propertyId, old.id))).map((v) => v.f)); const set: Record<string, unknown> = {};
  for (const k of ["propertyType", "areaSqm", "advertiserPhone", "advertiserName", "advertiserType", "publishedAt", "description"] as const) if (old[k] == null && f[k] != null) set[k] = f[k];
  if (old.wilayatId == null && f.wilayatId) for (const k of ["governorateId", "wilayatId", "areaId", "lat", "lng", "coordAccuracy"]) set[k] = f[k]; else if (f.coordAccuracy === "exact" && old.coordAccuracy !== "exact") Object.assign(set, { lat: f.lat, lng: f.lng, coordAccuracy: "exact" });
  let priceChanged = false; const rent = f.monthlyRentOmr as number | null; if (rent != null && rent !== old.monthlyRentOmr && !verified.has("rent")) { priceChanged = old.monthlyRentOmr != null; Object.assign(set, { monthlyRentOmr: rent, originalPrice: f.originalPrice, paymentPeriod: f.paymentPeriod, currency: f.currency });
    await ctx.db.insert(s.propertyPriceHistory).values({ propertyId: old.id, monthlyRentOmr: rent, sourceRecordId: recordId, observedAt: ctx.now() }); await ctx.db.insert(s.propertyHistory).values({ propertyId: old.id, event: "price", field: "monthly_rent_omr", oldValue: old.monthlyRentOmr?.toString() ?? null, newValue: String(rent), sourceRecordId: recordId, createdAt: ctx.now() }); }
  const merged = { ...old, ...set } as Prop; const missing = [merged.monthlyRentOmr == null && "monthly_rent", merged.areaSqm == null && "area", merged.advertiserPhone == null && "phone", merged.propertyType == null && "property_type", merged.wilayatId == null && "location"].filter(Boolean) as string[];
  const back = old.availability === "expired" || old.availability === "possibly_expired"; await ctx.db.update(s.properties).set({ ...set, features: { ...(f.features as object), ...old.features }, flags: [...new Set([...old.flags.filter((x) => x !== "period_unspecified" || merged.monthlyRentOmr == null), ...((f.flags as string[]) ?? []).filter((x) => x !== "period_unspecified" || merged.monthlyRentOmr == null)])], missingFields: missing, lastCheckedAt: ctx.now(), needsScoring: true, ...("lat" in set ? { needsLocation: true } : {}), ...(back ? { availability: "listed" } : {}) }).where(eq(s.properties.id, old.id)); return priceChanged;
}
async function saveClaims(ctx: Ctx, propertyId: string, n: NormalizedListing, r: typeof s.propertySourceRecords.$inferSelect) {
  const label = r.collectionMethod === "search_api" ? "Search result for the advert" : r.collectionMethod === "manual" ? "Entered by you" : "Advert"; await ctx.db.delete(s.propertyEvidence).where(and(eq(s.propertyEvidence.propertyId, propertyId), eq(s.propertyEvidence.sourceUrl, r.originalUrl), eq(s.propertyEvidence.kind, "advert_claim")));
  const facts: [string, unknown][] = [["monthly_rent", n.monthlyRentOmr], ["stated_price", n.originalPrice == null ? null : `${n.originalPrice} ${n.currency ?? ""} (${n.paymentPeriod ?? "period not stated"})`], ["area", n.areaSqm], ["property_type", n.propertyType], ...Object.entries(n.features)]; const values = facts.filter(([, v]) => v != null).map(([key, value]) => ({ propertyId, key, value, grade: "C", kind: "advert_claim", sourceLabel: label, sourceUrl: r.originalUrl, observedAt: ctx.now() })); if (values.length) await ctx.db.insert(s.propertyEvidence).values(values);
}
/** Joins two properties the user confirmed are the same. The older one is kept; every source link moves to it. */
export async function mergeProperties(ctx: Pick<Ctx, "db" | "now">, a: string, b: string) {
  const rows = await ctx.db.select().from(s.properties).where(and(or(eq(s.properties.id, a), eq(s.properties.id, b)), isNull(s.properties.deletedAt))); if (rows.length !== 2) throw new Error("Both properties must still exist"); const [keep, drop] = rows.sort((x, y) => +x.firstDiscoveredAt - +y.firstDiscoveredAt || x.id.localeCompare(y.id));
  await ctx.db.transaction(async (tx) => { await tx.update(s.propertySourceRecords).set({ propertyId: keep.id }).where(eq(s.propertySourceRecords.propertyId, drop.id)); await tx.update(s.propertyPriceHistory).set({ propertyId: keep.id }).where(eq(s.propertyPriceHistory.propertyId, drop.id)); await tx.update(s.propertyEvidence).set({ propertyId: keep.id }).where(and(eq(s.propertyEvidence.propertyId, drop.id), eq(s.propertyEvidence.kind, "advert_claim"))); await tx.execute(sql`update saved_properties sp set property_id = ${keep.id} where property_id = ${drop.id} and not exists (select 1 from saved_properties x where x.property_id = ${keep.id} and x.user_id = sp.user_id and x.project_id = sp.project_id)`);
    const fill: Record<string, unknown> = {}; for (const k of ["areaSqm", "advertiserPhone", "advertiserName", "advertiserType", "propertyType", "publishedAt"] as const) if (keep[k] == null && drop[k] != null) fill[k] = drop[k]; if (keep.monthlyRentOmr == null && drop.monthlyRentOmr != null) Object.assign(fill, { monthlyRentOmr: drop.monthlyRentOmr, paymentPeriod: drop.paymentPeriod, originalPrice: drop.originalPrice, currency: drop.currency });
    await tx.update(s.properties).set({ ...fill, features: { ...drop.features, ...keep.features }, needsScoring: true }).where(eq(s.properties.id, keep.id)); await tx.update(s.properties).set({ deletedAt: ctx.now() }).where(eq(s.properties.id, drop.id)); await tx.insert(s.propertyHistory).values({ propertyId: keep.id, event: "merged", oldValue: drop.id, newValue: keep.id, createdAt: ctx.now() });
    await tx.update(s.propertyMatchCandidates).set({ status: "merged" }).where(or(and(eq(s.propertyMatchCandidates.propertyAId, a), eq(s.propertyMatchCandidates.propertyBId, b)), and(eq(s.propertyMatchCandidates.propertyAId, b), eq(s.propertyMatchCandidates.propertyBId, a)))); await tx.update(s.propertyMatchCandidates).set({ status: "obsolete" }).where(and(eq(s.propertyMatchCandidates.status, "pending"), or(eq(s.propertyMatchCandidates.propertyAId, drop.id), eq(s.propertyMatchCandidates.propertyBId, drop.id)))); }); return keep.id;
}
