import { and, asc, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { analyzeLocations, resolvePlaces } from "@/agents/location-intelligence";
import { findCompetitors } from "@/agents/competitor-intelligence";
import { processRaw } from "@/agents/data-quality";
import { discoverLeads } from "@/agents/negotiation";
import { preflight } from "@/agents/orchestrator";
import { collectDirect, executeSearch, monitorListings, planSearch } from "@/agents/property-search";
import { scoreProperties } from "@/agents/property-scoring";
import { learningReport, notifyReport, propertyReport, sourceReport, weeklyReport } from "@/agents/reporting";
import { adjustStrategy, evaluate, learnFromFeedback, mineKeywords, runExperiments } from "@/agents/self-improvement";
import { discoverSources } from "@/agents/source-discovery";
import { validatePending } from "@/agents/source-validation";
import type { AgentKey } from "@/config/agents";
import { BudgetExceededError, CancelledError, createContext, NotConfiguredError, notify, type Ctx, type Providers } from "@/lib/context";
import { getDb, schema as s, type Db } from "@/lib/db/client";
import { dayOf } from "@/lib/time";
import { ProviderError } from "@/providers/search";
import { workflow, WORKFLOWS } from "./definitions";

const HANDLERS: Record<string, (ctx: Ctx) => Promise<unknown>> = {
  "orchestrator.preflight": preflight, "search.plan": planSearch, "search.execute": executeSearch, "search.collect": collectDirect, "quality.process": (c) => processRaw(c), "discovery.run": discoverSources, "validation.run": validatePending, "location.resolve": (c) => resolvePlaces(c), "location.analyze": (c) => analyzeLocations(c), "competitors.run": findCompetitors, "scoring.run": (c) => scoreProperties(c), "leads.run": discoverLeads,
  "learning.evaluate": evaluate, "learning.keywords": async (c) => ({ added: await mineKeywords(c) }), "learning.experiments": runExperiments, "learning.strategy": adjustStrategy, "feedback.learn": learnFromFeedback, "report.properties": propertyReport, "report.sources": sourceReport, "report.learning": learningReport, "report.notify": notifyReport, "report.weekly": weeklyReport, "monitor.run": monitorListings, "recovery.run": recover,
};
export type RunOptions = { db?: Db; providers?: Providers; now?: () => Date };
export class RunConflictError extends Error { constructor(k: string) { super(`${k} is already running`); this.name = "RunConflictError"; } }
export const STALE_MS = 10 * 60_000;

export function classifyError(e: unknown): "budget" | "not_configured" | "cancelled" | "rate_limit" | "temporary" | "permanent" {
  if (e instanceof BudgetExceededError) return "budget"; if (e instanceof NotConfiguredError) return "not_configured"; if (e instanceof CancelledError) return "cancelled"; if (e instanceof ProviderError) return e.status === 429 ? "rate_limit" : e.status && e.status < 500 && e.status !== 408 ? "permanent" : "temporary";
  return /timed? ?out|ECONN|EAI_AGAIN|ENOTFOUND|socket|network|fetch failed|terminating connection/i.test(String((e as Error)?.message)) ? "temporary" : "permanent";
}
/** The unique index on running workflows is the lock: a second start fails instead of running twice. */
export async function startRun(key: string, trigger: "manual" | "schedule" | "n8n" | "retry", o: RunOptions = {}) {
  const w = workflow(key); if (!w) throw new Error(`Unknown workflow ${key}`); const db = o.db ?? getDb(), now = (o.now ?? (() => new Date()))();
  await db.update(s.workflowRuns).set({ status: "failed", error: "Stopped responding", finishedAt: now }).where(and(eq(s.workflowRuns.workflow, key), eq(s.workflowRuns.status, "running"), lt(s.workflowRuns.heartbeatAt, new Date(Date.now() - STALE_MS))));
  const [run] = await db.insert(s.workflowRuns).values({ workflow: key, trigger, runDay: dayOf(now), startedAt: now, heartbeatAt: new Date() }).onConflictDoNothing().returning(); if (!run) throw new RunConflictError(key);
  await db.insert(s.agentTasks).values(w.steps.map((x) => ({ runId: run.id, step: x.step, agentKey: x.agent }))); return run;
}
export async function runStep(runId: string, step: string, o: RunOptions = {}): Promise<{ status: string; result?: unknown; error?: string; errorClass?: string; retry: boolean }> {
  const db = o.db ?? getDb(), T = s.agentTasks; const [run] = await db.select().from(s.workflowRuns).where(eq(s.workflowRuns.id, runId)); if (!run || run.status !== "running") return { status: "failed", error: "This run has already ended", errorClass: "cancelled", retry: false };
  const [task] = await db.update(T).set({ status: "running", attempt: sql`attempt + 1`, startedAt: new Date(), error: null, errorClass: null }).where(and(eq(T.runId, runId), eq(T.step, step), inArray(T.status, ["queued", "failed"]))).returning(); if (!task) { const [t] = await db.select().from(T).where(and(eq(T.runId, runId), eq(T.step, step))); return { status: t?.status ?? "failed", result: t?.result, retry: false }; }
  const agentKey = task.agentKey as AgentKey; const [agent] = await db.select().from(s.agents).where(eq(s.agents.key, agentKey)); if (agent && !agent.enabled) { await db.update(T).set({ status: "skipped", error: "This agent is switched off", finishedAt: new Date() }).where(eq(T.id, task.id)); return { status: "skipped", retry: false }; }
  const [ex] = await db.insert(s.agentExecutions).values({ agentKey, taskId: task.id }).returning(); const ctx = await createContext(agentKey, { db, runId, executionId: ex.id, providers: o.providers, now: o.now }); const beat = setInterval(() => { db.update(s.workflowRuns).set({ heartbeatAt: new Date() }).where(eq(s.workflowRuns.id, runId)).catch(() => {}); }, 30_000); const t0 = Date.now(); const close = (status: string, error?: string) => db.update(s.agentExecutions).set({ status, error, finishedAt: new Date(), durationMs: Date.now() - t0, costUsd: ctx.totals.cost, apiRequests: ctx.totals.requests }).where(eq(s.agentExecutions.id, ex.id));
  try { await ctx.checkCancelled(); const result = (await HANDLERS[step](ctx)) as Record<string, unknown>; await close("done"); await db.update(T).set({ status: "done", result: result ?? {}, finishedAt: new Date() }).where(eq(T.id, task.id)); return { status: "done", result, retry: false };
  } catch (e) { const errorClass = classifyError(e), error = (e as Error).message.slice(0, 1000); const status = errorClass === "budget" || errorClass === "not_configured" ? "skipped" : errorClass === "cancelled" ? "cancelled" : "failed"; await close(status, error); await db.update(T).set({ status, error, errorClass, finishedAt: new Date() }).where(eq(T.id, task.id)); await ctx.log(error, { step, errorClass }, status === "failed" ? "error" : "warn"); return { status, error, errorClass, retry: (errorClass === "temporary" || errorClass === "rate_limit") && task.attempt < task.maxAttempts };
  } finally { clearInterval(beat); await db.update(s.workflowRuns).set({ heartbeatAt: new Date() }).where(eq(s.workflowRuns.id, runId)); }
}
export async function finishRun(runId: string, o: RunOptions = {}) {
  const db = o.db ?? getDb(); const tasks = await db.select().from(s.agentTasks).where(eq(s.agentTasks.runId, runId)).orderBy(asc(s.agentTasks.createdAt)); const has = (x: string) => tasks.some((t) => t.status === x); const status = has("cancelled") ? "cancelled" : has("failed") ? "failed" : has("skipped") || has("queued") ? "partial" : "done"; const err = tasks.find((t) => t.error)?.error;
  await db.update(s.agentTasks).set({ status: "skipped", error: "An earlier step ended the run" }).where(and(eq(s.agentTasks.runId, runId), eq(s.agentTasks.status, "queued"))); const [run] = await db.update(s.workflowRuns).set({ status, error: err, finishedAt: (o.now ?? (() => new Date()))(), summary: Object.fromEntries(tasks.map((t) => [t.step, t.result ?? t.error ?? t.status])) }).where(and(eq(s.workflowRuns.id, runId), eq(s.workflowRuns.status, "running"))).returning();
  if (run && status === "failed") await notify(db, { level: "error", title: `${workflow(run.workflow)?.title ?? run.workflow} failed`, body: err ?? undefined, href: "/agents", dedupeKey: `run-${run.id}` }); return run ?? (await db.select().from(s.workflowRuns).where(eq(s.workflowRuns.id, runId)))[0];
}
/** Runs every step. A failed step does not block later ones that can work with what is already saved. */
export async function executeRun(runId: string, o: RunOptions = {}) {
  const db = o.db ?? getDb(); const [run] = await db.select().from(s.workflowRuns).where(eq(s.workflowRuns.id, runId)); const steps = workflow(run.workflow)!.steps;
  try { for (const st of steps) { let r = await runStep(runId, st.step, o); for (let i = 1; r.retry; i++) { await new Promise((ok) => setTimeout(ok, process.env.VITEST ? 1 : (r.errorClass === "rate_limit" ? 30_000 : 3000) * 2 ** (i - 1))); r = await runStep(runId, st.step, o); } if (r.status === "cancelled") break; } } finally { return await finishRun(runId, o); } // eslint-disable-line no-unsafe-finally
}
export const runWorkflow = async (key: string, trigger: "manual" | "schedule" | "retry" = "manual", o: RunOptions = {}) => executeRun((await startRun(key, trigger, o)).id, o);
export async function runMany(keys: string[], o: RunOptions = {}) { const out = []; for (const k of keys) { try { const r = await runWorkflow(k, "manual", o); out.push(r); if (r.status === "cancelled") break; } catch (e) { if (!(e instanceof RunConflictError)) throw e; } } return out; }

export async function recover(ctx: Ctx) {
  const R = s.workflowRuns, out = { stuck: 0, retried: [] as string[], alerts: 0 }; for (const r of await ctx.db.update(R).set({ status: "failed", error: "Stopped responding", finishedAt: ctx.now() }).where(and(eq(R.status, "running"), lt(R.heartbeatAt, new Date(Date.now() - STALE_MS)))).returning()) { out.stuck++; await ctx.db.update(s.agentTasks).set({ status: "failed", error: "Stopped responding", errorClass: "temporary" }).where(and(eq(s.agentTasks.runId, r.id), eq(s.agentTasks.status, "running"))); await ctx.db.update(s.agentExecutions).set({ status: "failed", error: "Stopped responding", finishedAt: ctx.now() }).where(and(eq(s.agentExecutions.status, "running"), sql`task_id in (select id from agent_tasks where run_id=${r.id})`)); }
  const today = dayOf(ctx.now()); for (const w of WORKFLOWS.filter((x) => !["WF01", "WF12"].includes(x.key))) { const runs = await ctx.db.select().from(R).where(and(eq(R.workflow, w.key), eq(R.runDay, today))).orderBy(desc(R.startedAt)); if (runs[0]?.status !== "failed") continue; const [t] = await ctx.db.select().from(s.agentTasks).where(and(eq(s.agentTasks.runId, runs[0].id), eq(s.agentTasks.status, "failed"))).limit(1); const temporary = ["temporary", "rate_limit"].includes(t?.errorClass ?? "");
    if (temporary && runs.filter((r) => r.trigger === "retry").length < 2 && !(await ctx.db.select({ id: R.id }).from(R).where(eq(R.status, "running"))).some((r) => r.id !== ctx.runId)) out.retried.push(w.key); else { await notify(ctx.db, { level: "error", title: `${w.title} needs attention`, body: runs[0].error ?? undefined, href: "/agents", dedupeKey: `attention-${w.key}-${today}` }); out.alerts++; } }
  if (out.retried.length) setTimeout(() => { void (async () => { for (const k of out.retried) await runWorkflow(k, "retry", { db: ctx.db }).catch(() => {}); })(); }, 10); await ctx.log(`Error check: ${out.stuck} stuck, ${out.retried.length} retried, ${out.alerts} need attention`, out); return out;
}
