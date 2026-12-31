import { and, eq, isNull, sql } from "drizzle-orm";
import { loadSettings, notify, spentSince, type Ctx } from "@/lib/context";
import { schema as s, type Db } from "@/lib/db/client";
import { dayOf, muscat, startOfDay } from "@/lib/time";
import type { Settings } from "@/config/settings";
import { WORKFLOWS } from "@/workflows/definitions";

/** Confirms there is something to do and money to do it with, and warns before a budget runs out. */
export async function preflight(ctx: Ctx) {
  const [p] = await ctx.db.select({ n: sql<number>`count(*)::int` }).from(s.businessProjects).where(and(eq(s.businessProjects.status, "active"), isNull(s.businessProjects.deletedAt))); const b = ctx.settings.budgets, day = dayOf(ctx.now()), month = startOfDay(day.slice(0, 8) + "01"); const usage: Record<string, { spent: number; limit: number }> = {};
  for (const [c, limit] of [["search", b.searchMonthlyUsd], ["ai", b.aiMonthlyUsd]] as const) { const spent = await spentSince(ctx.db, c, month); usage[c] = { spent, limit }; if (limit > 0 && spent >= (limit * b.warnAtPct) / 100) await notify(ctx.db, { level: "warn", title: `${c === "ai" ? "AI" : "Search"} budget is ${Math.round((spent / limit) * 100)}% used this month`, href: "/settings", dedupeKey: `budget-${c}-${day.slice(0, 7)}` }); }
  if (!p.n) await ctx.log("No active project, so there is nothing to research", {}, "warn"); return { activeProjects: p.n, usage, searchReady: !!ctx.search, aiReady: !!ctx.ai };
}
export type RunState = { workflow: string; status: string; trigger: string };
/** A stage is due when its time has passed today, it has not run, and every stage before it has ended. Clock time alone never starts one. */
export function dueWorkflows(now: Date, schedule: Settings["schedule"], runs: RunState[]): string[] {
  if (schedule.paused) return []; const { time, weekday } = muscat(now); const applies = (w: (typeof WORKFLOWS)[number]) => !!w.scheduleKey && (!w.weekly || weekday === schedule.weeklyDay); const of = (k: string) => runs.filter((r) => r.workflow === k);
  return WORKFLOWS.filter((w) => applies(w) && time >= schedule[w.scheduleKey!] && !of(w.key).length && w.after.every((k) => { const dep = WORKFLOWS.find((x) => x.key === k)!; if (!applies(dep)) return true; const r = of(k); return r.length > 0 && r.every((x) => x.status !== "running"); })).map((w) => w.key);
}
export async function due(db: Db, now = new Date()) { const st = await loadSettings(db); const runs = await db.select({ workflow: s.workflowRuns.workflow, status: s.workflowRuns.status, trigger: s.workflowRuns.trigger }).from(s.workflowRuns).where(eq(s.workflowRuns.runDay, dayOf(now))); return { due: dueWorkflows(now, st.schedule, runs), paused: st.schedule.paused }; }
