import { and, eq, gte, sql } from "drizzle-orm";
import { DEFAULTS, SETTINGS, type Settings } from "@/config/settings";
import type { AgentKey } from "@/config/agents";
import { aiProvider, type AiProvider, type AiRequest } from "@/providers/ai";
import { mapsProvider, type MapsProvider } from "@/providers/maps";
import { searchProvider, type SearchProvider, type SearchResult } from "@/providers/search";
import { fixtureProviders } from "@/providers/fixtures";
import { getDb, schema as s, type Db } from "./db/client";
import { env } from "./env";
import { makeSafeFetcher, type Fetcher } from "./safe-fetch";
import { startOfDay, dayOf } from "./time";

export class BudgetExceededError extends Error { constructor(public category: string, public period: string, public limit: number) { super(`The ${period} ${category} budget of $${limit} is used up`); this.name = "BudgetExceededError"; } }
export class NotConfiguredError extends Error { constructor(m: string) { super(m); this.name = "NotConfiguredError"; } }
export class CancelledError extends Error { constructor() { super("Stopped by user"); this.name = "CancelledError"; } }
export type Providers = { search: SearchProvider | null; ai: AiProvider | null; aiReason: string | null; maps: MapsProvider | null; fetcher: Fetcher };
export type Ctx = Providers & {
  db: Db; settings: Settings; agentKey: AgentKey; runId: string | null; executionId: string | null; now: () => Date; totals: { cost: number; requests: number };
  log: (message: string, data?: Record<string, unknown>, level?: "info" | "warn" | "error") => Promise<void>; checkCancelled: () => Promise<void>;
};
export async function loadSettings(db: Db): Promise<Settings> {
  const rows = await db.select().from(s.systemSettings); const out = structuredClone(DEFAULTS) as Record<string, unknown>;
  for (const r of rows) if (r.key in SETTINGS) { const p = SETTINGS[r.key as keyof Settings].safeParse({ ...(out[r.key] as object), ...(r.value as object) }); if (p.success) out[r.key] = p.data; }
  return out as Settings;
}
const g = globalThis as unknown as { __scoutProviders?: Providers };
export function liveProviders(): Providers {
  if (!g.__scoutProviders) { if (env().SCOUT_DEMO_MODE) g.__scoutProviders = fixtureProviders(); else { const ai = aiProvider(); g.__scoutProviders = { search: searchProvider(), ai: ai.provider, aiReason: ai.reason, maps: mapsProvider(), fetcher: makeSafeFetcher() }; } }
  return g.__scoutProviders;
}
export async function createContext(agentKey: AgentKey, o: Partial<Pick<Ctx, "db" | "runId" | "executionId" | "now"> & { providers: Providers }> = {}): Promise<Ctx> {
  const db = o.db ?? getDb(); const runId = o.runId ?? null, executionId = o.executionId ?? null;
  return {
    ...(o.providers ?? liveProviders()), db, settings: await loadSettings(db), agentKey, runId, executionId, now: o.now ?? (() => new Date()), totals: { cost: 0, requests: 0 },
    log: async (message, data, level = "info") => { await db.insert(s.agentActivityLogs).values({ agentKey, executionId, level, message: message.slice(0, 1000), data }); },
    checkCancelled: async () => { if (!runId) return; const [r] = await db.select({ c: s.workflowRuns.cancelRequested }).from(s.workflowRuns).where(eq(s.workflowRuns.id, runId)); if (r?.c) throw new CancelledError(); },
  };
}

type Category = "search" | "ai" | "maps" | "fetch";
export async function spentSince(db: Db, category: Category, since: Date) {
  const [r] = await db.select({ v: sql<number>`coalesce(sum(${s.apiUsage.costUsd}),0)::float` }).from(s.apiUsage).where(and(eq(s.apiUsage.category, category), gte(s.apiUsage.createdAt, since))); return r.v;
}
/**
 * The only way agents reach a paid API. The estimate is reserved under a lock before the call, so parallel runs cannot
 * overspend together. A failed call keeps its reservation because the provider may still have charged for it.
 */
export async function spend<T>(ctx: Ctx, u: { category: Category; provider: string; operation: string; estimate: number; model?: string }, call: () => Promise<{ value: T; cost?: number; inputTokens?: number; outputTokens?: number }>): Promise<T> {
  const day = dayOf(ctx.now()), b = ctx.settings.budgets;
  const id = await ctx.db.transaction(async (tx) => {
    if (u.category === "search" || u.category === "ai") {
      await tx.execute(sql`select pg_advisory_xact_lock(727402)`); const [daily, monthly] = u.category === "search" ? [b.searchDailyUsd, b.searchMonthlyUsd] : [b.aiDailyUsd, b.aiMonthlyUsd];
      if (u.estimate > 0) for (const [period, limit, since] of [["daily", daily, startOfDay(day)], ["monthly", monthly, startOfDay(day.slice(0, 8) + "01")]] as const) if ((await spentSince(tx as unknown as Db, u.category, since)) + u.estimate > limit + 1e-9) throw new BudgetExceededError(u.category, period, limit);
    }
    const [row] = await tx.insert(s.apiUsage).values({ provider: u.provider, category: u.category, operation: u.operation, model: u.model, agentKey: ctx.agentKey, costUsd: u.estimate, status: "reserved", createdAt: ctx.now() }).returning({ id: s.apiUsage.id }); return row.id;
  });
  ctx.totals.requests++;
  try {
    const r = await call(); const cost = r.cost ?? u.estimate; ctx.totals.cost += cost;
    await ctx.db.update(s.apiUsage).set({ status: "ok", costUsd: cost, inputTokens: r.inputTokens ?? 0, outputTokens: r.outputTokens ?? 0 }).where(eq(s.apiUsage.id, id)); return r.value;
  } catch (e) { ctx.totals.cost += u.estimate; await ctx.db.update(s.apiUsage).set({ status: "failed" }).where(eq(s.apiUsage.id, id)); throw e; }
}
export function webSearch(ctx: Ctx, query: string): Promise<SearchResult[]> {
  const p = ctx.search; if (!p) throw new NotConfiguredError("No search API key is set. Add BRAVE_SEARCH_API_KEY or TAVILY_API_KEY to .env");
  return spend(ctx, { category: "search", provider: p.name, operation: "web_search", estimate: p.costPerRequest }, async () => ({ value: await p.search(query, { count: ctx.settings.search.resultsPerQuery }) }));
}
export function askAi<T>(ctx: Ctx, r: AiRequest<T>, operation: string): Promise<T> {
  const p = ctx.ai; if (!p) throw new NotConfiguredError(ctx.aiReason ?? "No AI provider"); const max = r.maxTokens ?? 4000;
  return spend(ctx, { category: "ai", provider: p.name, operation, model: p.model(r.tier), estimate: p.estimate(r.tier, r.system.length + r.prompt.length, max) }, async () => { const x = await p.generate({ ...r, maxTokens: max }); return { value: x.data, cost: x.costUsd, inputTokens: x.inputTokens, outputTokens: x.outputTokens }; });
}
export async function notify(db: Db, n: { level: "info" | "warn" | "error"; title: string; body?: string; href?: string; dedupeKey?: string }) { await db.insert(s.notifications).values(n).onConflictDoNothing(); }
