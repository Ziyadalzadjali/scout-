import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { templateByKey } from "@/config/business-templates";
import { BudgetExceededError, NotConfiguredError, webSearch, type Ctx } from "@/lib/context";
import { schema as s } from "@/lib/db/client";
import { loadProject, type LoadedProject } from "@/lib/projects";
import { cleanText, findPhone, fold } from "@/lib/text";
import { domainOf, isSocial, sourceKey } from "@/lib/url";
import { draftMessage, negotiate } from "@/services/negotiation";
import { foreignMarket, loadMatcher, mentionsOman } from "@/services/places";
import { comparables } from "../property-scoring";
type Prop = typeof s.properties.$inferSelect;
const business = (p: LoadedProject) => { const t = templateByKey(p.settings.locationCriteria.template); return { en: t.labelEn, ar: t.labelAr }; };
export async function negotiationFor(ctx: Pick<Ctx, "db" | "now">, p: Prop, pr: LoadedProject) {
  if (p.monthlyRentOmr == null) return null; const [comp, hist] = await Promise.all([comparables(ctx.db, p), ctx.db.select().from(s.propertyPriceHistory).where(eq(s.propertyPriceHistory.propertyId, p.id))]);
  return negotiate({ rent: p.monthlyRentOmr, budget: pr.rules.rentBudget, ceiling: pr.rules.ceiling, areaSqm: p.areaSqm, comparablesPerSqm: comp.perSqm, priceHistory: hist.map((h) => h.monthlyRentOmr), daysListed: Math.floor((+ctx.now() - +(p.publishedAt ?? p.firstDiscoveredAt)) / 864e5) });
}
export async function createDraft(ctx: Pick<Ctx, "db" | "now">, pr: LoadedProject, t: { propertyId?: string; leadId?: string }) {
  let recipient: string | null = null, body; if (t.propertyId) { const [p] = await ctx.db.select().from(s.properties).where(eq(s.properties.id, t.propertyId)); if (!p) throw new Error("Property not found"); const n = await negotiationFor(ctx, p, pr); recipient = p.advertiserPhone; body = draftMessage({ business: business(pr), targetArea: pr.rules.targetArea, budget: pr.rules.rentBudget, propertyTitle: p.title.slice(0, 120), offer: n && p.monthlyRentOmr! > pr.rules.rentBudget ? n.opening : null }); }
  else { const [l] = await ctx.db.select().from(s.offMarketLeads).where(eq(s.offMarketLeads.id, t.leadId!)); if (!l) throw new Error("Lead not found"); recipient = l.phone ?? l.email; body = draftMessage({ business: business(pr), targetArea: pr.rules.targetArea, budget: pr.rules.rentBudget }); }
  const [d] = await ctx.db.insert(s.communicationDrafts).values({ projectId: pr.project.id, ...t, recipient, bodyEn: body.en, bodyAr: body.ar }).returning(); return d;
}
const LEAD_QUERIES: [kind: string, ar: string, en: string][] = [["property_manager", "شركة إدارة عقارات محلات تجارية {p} رقم الهاتف", "commercial property management {p} Oman contact"], ["building_operator", "مجمع تجاري تأجير محلات {p}", "commercial center leasing {p} Oman contact"], ["industrial_operator", "ورش للإيجار الصناعية {p}", "workshops for lease industrial area {p} Oman"]];
/** Looks for companies that manage space in the most promising areas. Results are leads, not available properties. */
export async function discoverLeads(ctx: Ctx) {
  const projects = await ctx.db.select({ id: s.businessProjects.id }).from(s.businessProjects).where(and(eq(s.businessProjects.status, "active"), isNull(s.businessProjects.deletedAt))); const match = await loadMatcher(ctx.db); const out = { searches: 0, leads: 0, drafts: 0, note: null as string | null };
  for (const { id } of projects) { const pr = (await loadProject(ctx.db, id))!; const areas = (await ctx.db.execute(sql`select w.name_en, w.name_ar from wilayats w join governorates g on g.id=w.governorate_id left join market_areas m on m.wilayat_id=w.id and m.project_id=${id} where ${pr.project.governorateCodes.length ? inArray(sql`g.code`, pr.project.governorateCodes) : sql`true`} order by m.within_budget desc nulls last, m.avg_score desc nulls last, w.times_searched asc, w.lat is null limit 12`)).rows as { name_en: string; name_ar: string }[]; if (!areas.length) continue; const week = Math.floor(+ctx.now() / 864e5) % areas.length;
    try { for (const [i, [kind, ar, en]] of LEAD_QUERIES.entries()) { await ctx.checkCancelled(); const a = areas[(week + i) % areas.length]; const res = await webSearch(ctx, i % 2 ? en.replace("{p}", a.name_en) : ar.replace("{p}", a.name_ar) + " سلطنة عمان"); out.searches++;
        for (const r of res) { const text = `${r.title} ${r.description}`, d = domainOf(r.url), place = match(fold(text)); if (!(mentionsOman(text, d) || (place && !foreignMarket(text))) || !/manag|leas|rent|real estate|mall|cent(er|re)|عقار|تأجير|تاجير|مجمع|إدارة|ورش/i.test(text)) continue; const [known] = await ctx.db.select({ c: s.sourceRegistry.category }).from(s.sourceRegistry).where(eq(s.sourceRegistry.domain, d)); if (["marketplace", "classified"].includes(known?.c)) continue; const phone = findPhone(text), email = text.match(/[\w.+-]+@[\w-]+\.[\w.-]{2,}/)?.[0]?.toLowerCase() ?? null;
          const [lead] = await ctx.db.insert(s.offMarketLeads).values({ projectId: id, name: cleanText(r.title.split(/ [|–—-] /)[0], 120), kind, url: r.url, dedupeKey: isSocial(r.url) ? sourceKey(r.url) : d, phone, email, governorateId: place?.governorateId, wilayatId: place?.wilayatId, confidence: phone || email ? "B" : "C", notes: r.description.slice(0, 400), sourceUrl: r.url, createdAt: ctx.now() }).onConflictDoNothing().returning(); if (lead) { out.leads++; if (phone || email) { await createDraft(ctx, pr, { leadId: lead.id }); out.drafts++; } } } } } catch (e) { if (e instanceof BudgetExceededError) { out.note = e.message; break; } if (e instanceof NotConfiguredError) throw e; throw e; } }
  await ctx.log(`Found ${out.leads} new leads and wrote ${out.drafts} drafts for your approval`, out); return out;
}
