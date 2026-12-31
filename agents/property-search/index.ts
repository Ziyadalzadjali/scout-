import { and, asc, eq, gte, inArray, isNotNull, isNull, lt, ne, sql } from "drizzle-orm";
import { BudgetExceededError, NotConfiguredError, notify, spend, webSearch, type Ctx } from "@/lib/context";
import { schema as s } from "@/lib/db/client";
import type { StrategyConfig } from "@/lib/db/schema";
import { hasArabic, fold } from "@/lib/text";
import { dayOf, startOfDay } from "@/lib/time";
import { canonicalUrl, domainOf, isSocial, listingIdFromUrl, sha256, sourceKey } from "@/lib/url";
import { collectPage, robotsCheck } from "@/providers/property-sources";
import { classifyResult, type RawListing } from "@/services/extract";
import { foreignMarket, loadMatcher, mentionsOman } from "@/services/places";

export const FIRST_STRATEGY: StrategyConfig = { allocation: { proven: 70, exploration: 20, experimental: 10 }, queriesPerRun: 24, pausedKeywordIds: [], sourcePriorities: {} };
export const activeStrategy = async (ctx: Pick<Ctx, "db">) => (await ctx.db.select().from(s.strategyVersions).where(eq(s.strategyVersions.isActive, true)))[0]?.config ?? FIRST_STRATEGY;
export function allocate(n: number, a: StrategyConfig["allocation"]) { const experimental = Math.round((n * a.experimental) / 100), exploration = Math.round((n * a.exploration) / 100); return { proven: Math.max(0, n - experimental - exploration), exploration, experimental }; }
const activeProjects = (ctx: Ctx) => ctx.db.select().from(s.businessProjects).where(and(eq(s.businessProjects.status, "active"), isNull(s.businessProjects.deletedAt)));

/** Decides what to search: keyword, place and source for each query. Under-searched governorates always go first. */
export async function planSearch(ctx: Ctx) {
  const projects = await activeProjects(ctx); if (!projects.length) return { planned: 0, reason: "No active project" };
  const strategy = await activeStrategy(ctx); const total = Math.min(strategy.queriesPerRun, ctx.settings.search.maxQueriesPerRun); const per = Math.max(1, Math.floor(total / projects.length)); let planned = 0; const executions: string[] = [];
  const recent = new Set((await ctx.db.select({ q: s.searchQueryHistory.query }).from(s.searchQueryHistory).where(and(eq(s.searchQueryHistory.status, "done"), gte(s.searchQueryHistory.executedAt, new Date(+ctx.now() - 3 * 864e5))))).map((r) => r.q));
  const manual = ctx.runId ? (await ctx.db.select({ t: s.workflowRuns.trigger }).from(s.workflowRuns).where(eq(s.workflowRuns.id, ctx.runId)))[0]?.t === "manual" : true;
  for (const p of projects) {
    const [st] = await ctx.db.select().from(s.projectSettings).where(eq(s.projectSettings.projectId, p.id)); const month = startOfDay(dayOf(ctx.now()).slice(0, 8) + "01").toISOString();
    const [use] = (await ctx.db.execute(sql`select coalesce(sum(h.cost_usd) filter (where h.executed_at >= ${month}::timestamptz),0)::float8 spent, max(h.executed_at) last from search_query_history h join search_executions e on e.id=h.execution_id where e.project_id=${p.id} and h.status='done'`)).rows as { spent: number; last: string | null }[];
    if (use.spent >= st.researchBudgetUsdMonthly && (ctx.search?.costPerRequest ?? 0) > 0) { await ctx.log(`${p.name}: monthly research budget of $${st.researchBudgetUsdMonthly} is used up`, {}, "warn"); continue; }
    if (!manual && (st.searchFrequency === "manual" || (st.searchFrequency === "weekly" && use.last && +ctx.now() - +new Date(use.last) < 6.5 * 864e5))) continue;
    const govs = await ctx.db.select().from(s.governorates).where(p.governorateCodes.length ? inArray(s.governorates.code, p.governorateCodes) : sql`true`); if (!govs.length) continue;
    const govById = new Map(govs.map((g) => [g.id, g])); const wil = (await ctx.db.select().from(s.wilayats).where(inArray(s.wilayats.governorateId, govs.map((g) => g.id))));
    const govCount = new Map<string, number>(); for (const w of wil) govCount.set(w.governorateId, (govCount.get(w.governorateId) ?? 0) + w.timesSearched);
    const nextPlace = () => { const g = [...govCount.entries()].sort((a, b) => a[1] - b[1])[0][0]; const w = wil.filter((x) => x.governorateId === g).sort((a, b) => a.timesSearched - b.timesSearched || Number(b.lat != null) - Number(a.lat != null))[0]; w.timesSearched++; govCount.set(g, govCount.get(g)! + 1); return w; };
    const keywords = (await ctx.db.select().from(s.searchKeywords).where(and(eq(s.searchKeywords.purpose, "property"), inArray(s.searchKeywords.status, ["active", "candidate"])))).filter((k) => !k.projectId || k.projectId === p.id);
    const active = keywords.filter((k) => k.status === "active" && !strategy.pausedKeywordIds.includes(k.id)).sort((a, b) => (b.performanceScore ?? 50) - (a.performanceScore ?? 50) || a.executions - b.executions || a.keyword.localeCompare(b.keyword)); if (!active.length) continue;
    const sources = (await ctx.db.select().from(s.sourceRegistry).where(and(eq(s.sourceRegistry.collectionMethod, "search_api"), inArray(s.sourceRegistry.status, ["active", "experimental", "restricted", "pending_validation", "discovered"]), isNull(s.sourceRegistry.deletedAt))));
    const rank = (x: (typeof sources)[number]) => strategy.sourcePriorities[x.id] ?? x.priority; const proven = sources.filter((x) => ["active", "restricted"].includes(x.status) || x.status === "experimental").sort((a, b) => rank(b) - rank(a)), fresh = sources.filter((x) => ["pending_validation", "discovered"].includes(x.status)).sort((a, b) => rank(b) - rank(a));
    const experiments = await ctx.db.select().from(s.learningExperiments).where(and(eq(s.learningExperiments.status, "running"), isNotNull(s.learningExperiments.keywordId))); const mix = allocate(per, strategy.allocation); if (!experiments.length) { mix.proven += mix.experimental; mix.experimental = 0; }
    const jobs: (typeof s.searchQueryHistory.$inferInsert)[] = []; const [ex] = await ctx.db.insert(s.searchExecutions).values({ projectId: p.id, runId: ctx.runId, status: "planned", allocation: mix, startedAt: ctx.now() }).returning();
    const push = (strategyName: string, k: (typeof keywords)[number], src: (typeof sources)[number] | null, experimentId?: string) => {
      const w = nextPlace(); const ar = hasArabic(k.keyword), place = ar ? w.nameAr : w.nameEn; const q = `${src ? `site:${src.domain} ` : ""}${k.keyword} ${place}${/oman|عمان/i.test(k.keyword) || src ? "" : ar ? " سلطنة عمان" : " Oman"}`; if (recent.has(q)) return false; recent.add(q);
      jobs.push({ executionId: ex.id, keywordId: k.id, sourceId: src?.id, experimentId, wilayatId: w.id, governorateId: govById.get(w.governorateId)!.id, query: q, strategy: strategyName, createdAt: ctx.now() }); return true; };
    // Every third proven query searches the open web, so a good source cannot hide the rest of the market.
    for (let i = 0, tries = 0; i < mix.proven && tries < mix.proven * 4; tries++) if (push("proven", active[tries % Math.min(active.length, Math.max(6, Math.ceil(active.length / 2)))], tries % 3 === 2 || !proven.length ? null : proven[tries % proven.length])) i++;
    const untried = [...active].sort((a, b) => a.executions - b.executions); for (let i = 0, tries = 0; i < mix.exploration && tries < mix.exploration * 4; tries++) if (push("exploration", untried[tries % untried.length], fresh.length ? fresh[tries % fresh.length] : null)) i++;
    for (let i = 0, tries = 0; i < mix.experimental && tries < mix.experimental * 4; tries++) { const e = experiments[tries % experiments.length]; const k = keywords.find((x) => x.id === e.keywordId); if (k && push("experimental", k, null, e.id)) i++; }
    if (jobs.length) await ctx.db.insert(s.searchQueryHistory).values(jobs); await ctx.db.update(s.searchExecutions).set({ planned: jobs.length }).where(eq(s.searchExecutions.id, ex.id)); planned += jobs.length; executions.push(ex.id);
  }
  await ctx.log(`Planned ${planned} searches`, { executions }); return { planned };
}

type Perf = Partial<Record<"attempts" | "successes" | "listings" | "uniqueListings" | "relevantListings" | "duplicates" | "expired" | "costUsd" | "durationMs", number>>;
export async function recordPerformance(ctx: Ctx, sourceId: string, p: Perf) {
  const t = s.sourcePerformance, add = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, sql`${t[k as keyof Perf]} + ${v}`]));
  await ctx.db.insert(t).values({ sourceId, day: dayOf(ctx.now()), ...p }).onConflictDoUpdate({ target: [t.sourceId, t.day], set: add });
}
/** Stores one raw advert. Returns whether its URL is new to us. */
export async function saveRaw(ctx: Ctx, sourceId: string, raw: RawListing, method: string, queryId?: string): Promise<{ id: string; isNew: boolean }> {
  const t = s.propertySourceRecords, canonical = canonicalUrl(raw.url), listingId = listingIdFromUrl(raw.url), hash = sha256(JSON.stringify([raw.title, raw.description, raw.price, raw.period, raw.areaSqm, raw.locationText]));
  const [old] = await ctx.db.select().from(t).where(sql`${t.canonicalUrl} = ${canonical} or (${t.sourceId} = ${sourceId} and ${t.listingId} = ${listingId})`).limit(1);
  if (old) { const changed = old.contentHash !== hash;
    // Search snippets reword themselves daily; only re-read a snippet when it carries at least as much text as before.
    const useful = changed && (method !== "search_api" || (raw.description ?? "").length >= (old.rawDescription ?? "").length);
    await ctx.db.update(t).set({ lastSeenAt: ctx.now(), missCount: 0, ...(useful ? { rawTitle: raw.title, rawDescription: raw.description, raw: raw as never, contentHash: hash, processingStatus: "raw" } : {}) }).where(eq(t.id, old.id)); if (old.propertyId) await ctx.db.update(s.properties).set({ lastCheckedAt: ctx.now(), availability: sql`case when availability in ('possibly_expired') then 'listed' else availability end` }).where(eq(s.properties.id, old.propertyId)); return { id: old.id, isNew: false }; }
  const [r] = await ctx.db.insert(t).values({ sourceId, queryId, listingId, originalUrl: raw.url, canonicalUrl: canonical, rawTitle: raw.title, rawDescription: raw.description, raw: raw as never, contentHash: hash, collectionMethod: method, firstSeenAt: ctx.now(), lastSeenAt: ctx.now() }).returning({ id: t.id }); return { id: r.id, isNew: true };
}
export async function registerSource(ctx: Ctx, x: { url: string; name: string; category: string; via: string; depth?: number; notes?: string; gov?: string | null }) {
  const key = sourceKey(x.url); const [have] = await ctx.db.select().from(s.sourceRegistry).where(sql`${s.sourceRegistry.canonicalKey} = ${key} or ${domainOf(x.url)} = any(${s.sourceRegistry.aliases})`); if (have) return { source: have, isNew: false };
  const social = isSocial(x.url), base = social ? `https://${key}` : new URL(x.url).origin;
  const [source] = await ctx.db.insert(s.sourceRegistry).values({ name: x.name.slice(0, 120), url: base, canonicalKey: key, domain: domainOf(x.url), category: social ? "social" : x.category, status: social && !key.startsWith("t.me") ? "authentication_required" : "pending_validation", collectionMethod: social ? "manual" : "search_api", discoveryMethod: x.via, discoveryDepth: x.depth ?? 0, geographicCoverage: x.gov ? [x.gov] : [], notes: x.notes, createdAt: ctx.now() }).onConflictDoNothing().returning(); return source ? { source, isNew: true } : { source: (await ctx.db.select().from(s.sourceRegistry).where(eq(s.sourceRegistry.canonicalKey, key)))[0], isNew: false };
}

export async function executeSearch(ctx: Ctx) {
  const q = s.searchQueryHistory; const jobs = await ctx.db.select().from(q).where(eq(q.status, "planned")).orderBy(asc(q.createdAt)).limit(200); const match = await loadMatcher(ctx.db); const out = { executed: 0, failed: 0, skipped: 0, results: 0, newListings: 0 }; const touched = new Set(jobs.map((j) => j.executionId)); let stop: string | null = null, budget: BudgetExceededError | null = null;
  for (const job of jobs) {
    await ctx.checkCancelled(); const t0 = Date.now(); let results;
    try { results = await webSearch(ctx, job.query); } catch (e) {
      if (e instanceof BudgetExceededError || e instanceof NotConfiguredError) { stop = e.message; if (e instanceof NotConfiguredError) { await ctx.db.update(q).set({ status: "skipped", error: stop }).where(eq(q.status, "planned")); throw e; } budget = e; break; }
      await ctx.db.update(q).set({ status: "failed", error: (e as Error).message, executedAt: ctx.now() }).where(eq(q.id, job.id)); if (job.sourceId) await recordPerformance(ctx, job.sourceId, { attempts: 1 }); out.failed++; if (out.failed >= 5 && out.executed === 0) throw e; continue; }
    let relevant = 0, unique = 0; const cost = ctx.search!.costPerRequest;
    for (const r of results) {
      const text = `${r.title} ${r.description}`, dom = domainOf(r.url), place = match(fold(text)); if (!(mentionsOman(text, dom) || (place && !foreignMarket(text)))) continue;
      const c = classifyResult(r.url, r.title, r.description); if (c.kind === "irrelevant") continue;
      const { source, isNew: newSource } = await registerSource(ctx, { url: r.url, name: dom, category: "classified", via: "property_search", notes: `Found while searching for "${job.query}"` }); if (["disabled", "archived"].includes(source.status)) continue;
      if (newSource) await ctx.db.insert(s.sourceDiscoveryHistory).values({ runId: ctx.runId, query: job.query, sourceId: source.id, candidateUrl: r.url, candidateKey: source.canonicalKey, outcome: "saved", reason: "Found during property search", category: source.category, createdAt: ctx.now() });
      if (c.kind !== "listing") continue; relevant++; const saved = await saveRaw(ctx, source.id, { url: r.url, title: r.title, description: r.description, publishedAt: null }, "search_api", job.id); if (saved.isNew) unique++;
      await recordPerformance(ctx, source.id, { listings: 1, uniqueListings: saved.isNew ? 1 : 0 });
    }
    if (job.sourceId) await recordPerformance(ctx, job.sourceId, { attempts: 1, successes: 1, costUsd: cost, durationMs: Date.now() - t0 });
    await ctx.db.update(q).set({ status: "done", resultsCount: results.length, relevantCount: relevant, uniqueCount: unique, costUsd: cost, durationMs: Date.now() - t0, executedAt: ctx.now() }).where(eq(q.id, job.id));
    if (job.keywordId) await ctx.db.update(s.searchKeywords).set({ executions: sql`executions + 1`, resultsCount: sql`results_count + ${results.length}`, relevantCount: sql`relevant_count + ${relevant}`, uniqueCount: sql`unique_count + ${unique}`, successes: sql`successes + ${relevant > 0 ? 1 : 0}`, lastExecutedAt: ctx.now() }).where(eq(s.searchKeywords.id, job.keywordId));
    if (job.wilayatId) await ctx.db.update(s.wilayats).set({ timesSearched: sql`times_searched + 1`, lastSearchedAt: ctx.now() }).where(eq(s.wilayats.id, job.wilayatId)); out.executed++; out.results += results.length; out.newListings += unique;
  }
  if (stop) { out.skipped = (await ctx.db.update(q).set({ status: "skipped", error: stop }).where(eq(q.status, "planned")).returning({ id: q.id })).length; await ctx.log(stop, out, "warn"); await notify(ctx.db, { level: "warn", title: "Searching stopped: budget reached", body: stop, href: "/settings", dedupeKey: `budget-search-${dayOf(ctx.now())}` }); }
  for (const id of touched) await ctx.db.update(s.searchExecutions).set({ status: stop ? "stopped_budget" : "done", finishedAt: ctx.now(), executed: sql`(select count(*) from search_query_history h where h.execution_id = ${id} and h.status='done')`, failed: sql`(select count(*) from search_query_history h where h.execution_id = ${id} and h.status='failed')`, results: sql`(select coalesce(sum(results_count),0) from search_query_history h where h.execution_id = ${id})`, newListings: sql`(select coalesce(sum(unique_count),0) from search_query_history h where h.execution_id = ${id})` }).where(eq(s.searchExecutions.id, id));
  await ctx.log(`Ran ${out.executed} searches and found ${out.newListings} new adverts`, out); if (budget && !out.executed) throw budget; return out; // nothing could run, so the step is not reported as done
}
/** Reads pages directly, only from sources whose rules were checked and allow it. robots.txt is checked again on each run. */
export async function collectDirect(ctx: Ctx) {
  const rows = await ctx.db.select({ src: s.sourceRegistry, cfg: s.sourceCollectionConfigs }).from(s.sourceRegistry).innerJoin(s.sourceCollectionConfigs, eq(s.sourceCollectionConfigs.sourceId, s.sourceRegistry.id)).where(and(inArray(s.sourceRegistry.status, ["active", "experimental"]), inArray(s.sourceRegistry.collectionMethod, ["public_html", "feed", "official_api"]), eq(s.sourceRegistry.permissionStatus, "allowed"), isNull(s.sourceRegistry.deletedAt))).orderBy(sql`${s.sourceRegistry.priority} desc`); const out = { sources: 0, pages: 0, listings: 0, newListings: 0, errors: 0 };
  for (const { src, cfg } of rows) { out.sources++;
    for (const [i, url] of cfg.entryUrls.slice(0, cfg.maxPagesPerRun).entries()) { await ctx.checkCancelled(); if (i && !process.env.VITEST) await new Promise((r) => setTimeout(r, cfg.minIntervalSeconds * 1000)); const t0 = Date.now();
      try { const robots = await robotsCheck(ctx.fetcher, url); if (!robots.allowed) { await ctx.db.update(s.sourceRegistry).set({ status: "restricted", permissionStatus: "prohibited", permissionNotes: robots.detail }).where(eq(s.sourceRegistry.id, src.id)); await ctx.log(`${src.name}: collection stopped, ${robots.detail}`, {}, "warn"); break; }
        const page = await spend(ctx, { category: "fetch", provider: src.domain, operation: "page", estimate: 0 }, async () => ({ value: await collectPage(ctx.fetcher, url) })); if (page.status !== 200) throw new Error(`Page answered ${page.status}`); let fresh = 0; for (const l of page.listings) if ((await saveRaw(ctx, src.id, l, src.collectionMethod)).isNew) fresh++;
        out.pages++; out.listings += page.listings.length; out.newListings += fresh; await recordPerformance(ctx, src.id, { attempts: 1, successes: 1, listings: page.listings.length, uniqueListings: fresh, durationMs: Date.now() - t0 }); await ctx.db.update(s.sourceRegistry).set({ lastCheckedAt: ctx.now(), lastSuccessAt: ctx.now() }).where(eq(s.sourceRegistry.id, src.id));
      } catch (e) { out.errors++; await recordPerformance(ctx, src.id, { attempts: 1, durationMs: Date.now() - t0 }); await ctx.db.update(s.sourceRegistry).set({ lastCheckedAt: ctx.now() }).where(eq(s.sourceRegistry.id, src.id)); await ctx.log(`${src.name}: ${(e as Error).message}`, { url }, "warn"); } } }
  await ctx.log(`Read ${out.pages} pages from ${out.sources} permitted sources`, out); return out;
}
/** Re-checks known adverts. Where we may read the page we look; otherwise we only say it has not been seen lately. */
export async function monitorListings(ctx: Ctx) {
  const t = s.propertySourceRecords, out = { checked: 0, gone: 0, stale: 0, changed: 0 };
  const rows = await ctx.db.select({ r: t, src: s.sourceRegistry }).from(t).innerJoin(s.sourceRegistry, eq(s.sourceRegistry.id, t.sourceId)).innerJoin(s.properties, eq(s.properties.id, t.propertyId)).where(and(inArray(s.sourceRegistry.collectionMethod, ["public_html", "official_api"]), eq(s.sourceRegistry.permissionStatus, "allowed"), inArray(s.sourceRegistry.status, ["active", "experimental"]), ne(s.properties.availability, "expired"), isNull(s.properties.deletedAt))).orderBy(asc(s.properties.lastCheckedAt)).limit(ctx.settings.search.recheckPerRun);
  for (const { r, src } of rows) { await ctx.checkCancelled(); try { if (!(await robotsCheck(ctx.fetcher, r.originalUrl)).allowed) continue; const page = await spend(ctx, { category: "fetch", provider: src.domain, operation: "recheck", estimate: 0 }, async () => ({ value: await collectPage(ctx.fetcher, r.originalUrl) })); out.checked++;
      if ([404, 410].includes(page.status)) { const miss = r.missCount + 1; await ctx.db.update(t).set({ missCount: miss }).where(eq(t.id, r.id)); const next = miss >= 2 ? "expired" : "possibly_expired"; await setAvailability(ctx, r.propertyId!, next, r.id); if (next === "expired") { out.gone++; await recordPerformance(ctx, src.id, { expired: 1 }); } }
      else if (page.status === 200) { const same = page.listings.find((l) => canonicalUrl(l.url) === r.canonicalUrl); if (same) { await saveRaw(ctx, src.id, same, src.collectionMethod); const [now] = await ctx.db.select({ st: t.processingStatus }).from(t).where(eq(t.id, r.id)); if (now.st === "raw") out.changed++; } else await ctx.db.update(s.properties).set({ lastCheckedAt: ctx.now() }).where(eq(s.properties.id, r.propertyId!)); }
    } catch (e) { await ctx.log(`Could not re-check an advert: ${(e as Error).message}`, { url: r.originalUrl }, "warn"); } }
  const cutoff = new Date(+ctx.now() - ctx.settings.search.staleAfterDays * 864e5); for (const p of await ctx.db.select({ id: s.properties.id }).from(s.properties).where(and(lt(s.properties.lastCheckedAt, cutoff), inArray(s.properties.availability, ["listed", "unknown"]), isNull(s.properties.deletedAt)))) { await setAvailability(ctx, p.id, "possibly_expired"); out.stale++; }
  await ctx.log(`Re-checked ${out.checked} adverts; ${out.gone} are gone and ${out.stale} have not been seen for ${ctx.settings.search.staleAfterDays} days`, out); return out;
}
async function setAvailability(ctx: Ctx, id: string, to: string, recordId?: string) { const [p] = await ctx.db.select({ a: s.properties.availability }).from(s.properties).where(eq(s.properties.id, id)); if (!p || p.a === to) return; await ctx.db.update(s.properties).set({ availability: to }).where(eq(s.properties.id, id)); await ctx.db.insert(s.propertyHistory).values({ propertyId: id, event: "availability", field: "availability", oldValue: p.a, newValue: to, sourceRecordId: recordId, createdAt: ctx.now() }); }
