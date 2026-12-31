import { z } from "zod";
/** Settings an admin can change in the dashboard. Agents can read them and never write them. */
const pct = z.number().int().min(0).max(100);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const SETTINGS = {
  budgets: z.object({ searchDailyUsd: z.number().min(0).max(1000), searchMonthlyUsd: z.number().min(0).max(10000), aiDailyUsd: z.number().min(0).max(1000), aiMonthlyUsd: z.number().min(0).max(10000), warnAtPct: pct }),
  discovery: z.object({ maxDepth: z.number().int().min(1).max(5), maxCandidatesPerDay: z.number().int().min(1).max(500), maxTestsPerDay: z.number().int().min(1).max(200), maxMinutes: z.number().int().min(1).max(240), queriesPerRun: z.number().int().min(1).max(50) }),
  learning: z.object({ minProvenPct: pct, maxProvenPct: pct, minExplorationPct: pct, minExperimentalPct: pct, maxRunningExperiments: z.number().int().min(0).max(10), experimentSamples: z.number().int().min(5).max(200), newKeywordsPerDay: z.number().int().min(0).max(20) }).refine((v) => v.minProvenPct <= v.maxProvenPct && v.minProvenPct + v.minExplorationPct + v.minExperimentalPct <= 100, "Limits must fit within 100%"),
  search: z.object({ maxQueriesPerRun: z.number().int().min(1).max(200), resultsPerQuery: z.number().int().min(1).max(20), staleAfterDays: z.number().int().min(1).max(180), recheckPerRun: z.number().int().min(0).max(200) }),
  schedule: z.object({ paused: z.boolean(), discovery: time, validation: time, search: time, location: time, scoring: time, report: time, learning: time, monitor: time, weeklyDay: z.number().int().min(0).max(6) }),
  ai: z.object({ explainScores: z.boolean(), maxExplanationsPerRun: z.number().int().min(0).max(100), analyzeProjects: z.boolean() }),
} as const;
export type Settings = { [K in keyof typeof SETTINGS]: z.infer<(typeof SETTINGS)[K]> };
export const DEFAULTS: Settings = {
  budgets: { searchDailyUsd: 0.25, searchMonthlyUsd: 5, aiDailyUsd: 0.25, aiMonthlyUsd: 5, warnAtPct: 80 },
  discovery: { maxDepth: 3, maxCandidatesPerDay: 50, maxTestsPerDay: 20, maxMinutes: 60, queriesPerRun: 8 },
  learning: { minProvenPct: 50, maxProvenPct: 85, minExplorationPct: 10, minExperimentalPct: 5, maxRunningExperiments: 3, experimentSamples: 20, newKeywordsPerDay: 3 },
  search: { maxQueriesPerRun: 24, resultsPerQuery: 20, staleAfterDays: 21, recheckPerRun: 20 },
  schedule: { paused: false, discovery: "05:00", validation: "06:00", search: "07:00", location: "08:00", scoring: "09:00", report: "10:00", learning: "23:00", monitor: "12:00", weeklyDay: 0 },
  ai: { explainScores: true, maxExplanationsPerRun: 10, analyzeProjects: true },
};
