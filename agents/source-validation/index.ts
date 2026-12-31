import { and, asc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { BudgetExceededError, NotConfiguredError, webSearch, type Ctx } from "@/lib/context";
import { schema as s } from "@/lib/db/client";
import { UnsafeUrlError } from "@/lib/safe-fetch";
import { termsProhibitCollection } from "@/lib/robots";
import { fold } from "@/lib/text";
import { dayOf, startOfDay } from "@/lib/time";
import { domainOf } from "@/lib/url";
import { collectPage, robotsCheck } from "@/providers/property-sources";
import { classifyResult, normalizeListing, type RawListing } from "@/services/extract";
import { loadMatcher, mentionsOman } from "@/services/places";

type Source = typeof s.sourceRegistry.$inferSelect; type Check = { check: string; passed: boolean | null; detail: string };
/**
 * Decides how, or whether, a source may be used.
 *  - Reading pages directly needs all of: robots.txt allows it, terms were found and do not forbid it, no login, adverts readable.
 *  - Otherwise the source can still be used through the search API, which never touches the site.
 */
export async function validateSource(ctx: Ctx, src: Source) {
  const checks: Check[] = []; const add = (check: string, passed: boolean | null, detail: string) => { checks.push({ check, passed, detail }); return passed; }; const match = await loadMatcher(ctx.db); let status = src.status, method = src.collectionMethod, permission = src.permissionStatus, notes = src.permissionNotes, samples = 0, entry: string[] = [], unreachable = false;
  const usable = (l: RawListing[], needOman: boolean) => l.filter((x) => { const n = normalizeListing(x, ctx.now()); return n.propertyType && (!needOman || !!match(n.locationText) || mentionsOman(`${x.title} ${x.description ?? ""}`, src.domain)); });
  if (src.requiresPayment) { add("payment", false, "Needs a paid subscription. You decide whether to subscribe."); return finish("subscription_required", "none"); }
  let direct = false;
  if (permission === "prohibited") add("terms", false, notes ?? "The terms forbid automated collection");
  else { try { const [cfg] = await ctx.db.select().from(s.sourceCollectionConfigs).where(eq(s.sourceCollectionConfigs.sourceId, src.id)); entry = cfg?.entryUrls.length ? cfg.entryUrls : [src.url]; const robots = await robotsCheck(ctx.fetcher, entry[0]);
      if (!robots.allowed) { add("robots", false, robots.detail); if (/disallow/.test(robots.detail)) { permission = "prohibited"; notes = robots.detail; } else unreachable = true; }
      else { add("robots", true, robots.detail); const page = await collectPage(ctx.fetcher, entry[0]);
        if ([401, 403].includes(page.status) || (page.hasPasswordField && page.listings.length === 0)) { add("access", false, page.status === 200 ? "The page asks for a login" : `The site answered ${page.status}`); if (page.status !== 403) return finish("authentication_required", "manual"); permission = "prohibited"; notes = "The site refuses automated visits (403)"; }
        else if (page.status !== 200) { add("access", false, `The site answered ${page.status}`); unreachable = true; }
        else { add("access", true, "The page opens"); const termsUrl = page.links.find((l) => /terms|conditions of use|الشروط|شروط/i.test(`${l.text} ${l.url}`) && domainOf(l.url) === src.domain)?.url; let bad: string | null = null, readTerms = false;
          if (termsUrl && (await robotsCheck(ctx.fetcher, termsUrl)).allowed) { const t = await collectPage(ctx.fetcher, termsUrl); if (t.status === 200 && t.text.length > 100) { readTerms = true; bad = termsProhibitCollection(t.text); } }
          if (bad) { add("terms", false, `Terms forbid it: "${bad}"`); permission = "prohibited"; notes = bad; } else if (!readTerms) add("terms", null, "No terms page could be read, so the site is not collected directly until you review it");
          else add("terms", true, "Terms were read and do not forbid automated collection");
          if (!bad && entry.length === 1) { const more = page.links.filter((l) => domainOf(l.url) === src.domain && /(shop|commercial|retail|محل|تجاري).*(rent|let|lease|ايجار|إيجار)|(rent|ايجار|إيجار).*(shop|commercial|محل|تجاري)/i.test(`${l.text} ${decodeURIComponent(l.url.replace(/%(?![0-9a-f]{2})/gi, ""))}`) && classifyResult(l.url, l.text, "").kind !== "listing").map((l) => l.url); if (more.length) entry = [...new Set([...entry, ...more])].slice(0, 5); }
          if (!bad) { let good = usable(page.listings, true); for (const u of entry.slice(1, 3)) { if (good.length >= 3) break; if ((await robotsCheck(ctx.fetcher, u)).allowed) good = [...good, ...usable((await collectPage(ctx.fetcher, u)).listings, true)]; } samples = good.length; add("extraction", samples > 0, samples ? `${samples} commercial adverts could be read` : "No commercial adverts could be read"); direct = readTerms && samples > 0; if (readTerms) { permission = "allowed"; notes = "robots.txt and terms were checked automatically"; } } } }
    } catch (e) { if (e instanceof UnsafeUrlError) { add("security", false, e.message); return finish("disabled", "none"); } add("access", false, `The site could not be reached: ${(e as Error).message}`); unreachable = true; } }
  if (direct) { await ctx.db.insert(s.sourceCollectionConfigs).values({ sourceId: src.id, entryUrls: entry }).onConflictDoUpdate({ target: s.sourceCollectionConfigs.sourceId, set: { entryUrls: entry } }); return finish(samples >= 3 ? "active" : "experimental", src.collectionMethod === "feed" ? "feed" : "public_html"); }
  // Second route: does the licensed search API return usable adverts from this domain?
  if (!["government", "geographic", "social"].includes(src.category)) { try { const res = await webSearch(ctx, `site:${src.domain} محل للإيجار عمان`); const good = res.filter((r) => domainOf(r.url) === src.domain && (classifyResult(r.url, r.title, r.description).kind !== "irrelevant") && (mentionsOman(`${r.title} ${r.description}`, src.domain) || !!match(fold(`${r.title} ${r.description}`)))); samples = good.length; add("search_api", samples > 0, samples ? `The search API returns ${samples} relevant pages from this site` : "The search API returns nothing useful from this site"); if (samples) return finish(permission === "prohibited" ? "restricted" : samples >= 3 ? "active" : "experimental", "search_api"); }
    catch (e) { if (e instanceof BudgetExceededError || e instanceof NotConfiguredError) { add("search_api", null, e.message); return finish("pending_validation", method === "none" ? "search_api" : method); } add("search_api", null, (e as Error).message); return finish("temporarily_unavailable", method); } }
  return finish(unreachable ? "temporarily_unavailable" : permission === "prohibited" ? "restricted" : "disabled", permission === "prohibited" ? "none" : method);
  async function finish(newStatus: string, newMethod: string) { status = newStatus; method = newMethod; await ctx.db.insert(s.sourceValidationResults).values({ sourceId: src.id, decision: status, checks, sampleCount: samples, createdAt: ctx.now() }); await ctx.db.update(s.sourceRegistry).set({ status, collectionMethod: method, permissionStatus: permission, permissionNotes: notes, lastCheckedAt: ctx.now(), ...(samples ? { lastSuccessAt: ctx.now() } : {}) }).where(eq(s.sourceRegistry.id, src.id)); return { status, method, checks, samples }; }
}
export async function validatePending(ctx: Ctx) {
  const used = (await ctx.db.select({ n: sql<number>`count(*)::int` }).from(s.sourceValidationResults).where(gte(s.sourceValidationResults.createdAt, startOfDay(dayOf(ctx.now())))))[0].n, left = Math.max(0, ctx.settings.discovery.maxTestsPerDay - used); const week = new Date(+ctx.now() - 7 * 864e5);
  const rows = left ? await ctx.db.select().from(s.sourceRegistry).where(and(isNull(s.sourceRegistry.deletedAt), sql`(${inArray(s.sourceRegistry.status, ["pending_validation", "discovered", "testing"])} and ${s.sourceRegistry.collectionMethod} <> 'manual' or (${s.sourceRegistry.status} = 'temporarily_unavailable' and ${s.sourceRegistry.lastCheckedAt} < ${week.toISOString()}::timestamptz))`)).orderBy(sql`${s.sourceRegistry.priority} desc`, asc(s.sourceRegistry.createdAt)).limit(left) : []; const out = { tested: 0, activated: 0, restricted: 0, rejected: 0, dailyLimitReached: left === 0 };
  for (const r of rows) { await ctx.checkCancelled(); await ctx.db.update(s.sourceRegistry).set({ status: "testing" }).where(eq(s.sourceRegistry.id, r.id)); try { const v = await validateSource(ctx, r); out.tested++; if (["active", "experimental"].includes(v.status)) out.activated++; else if (v.status === "restricted") out.restricted++; else if (v.status === "disabled") out.rejected++; await ctx.log(`${r.name}: ${v.status.replace(/_/g, " ")}`, { checks: v.checks }); } catch (e) { await ctx.db.update(s.sourceRegistry).set({ status: r.status === "testing" ? "pending_validation" : r.status }).where(eq(s.sourceRegistry.id, r.id)); throw e; } }
  return out;
}
