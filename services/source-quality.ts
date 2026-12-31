export type SourceStats = { listings: number; relevant: number; unique: number; duplicates: number; expired: number; attempts: number; successes: number; fresh7d: number; complete: number; governorates: number; underservedGovernorates: number };
export type SourceScore = { score: number; classification: string; breakdown: Record<string, { points: number; max: number; evidence: string }>; samples: number };
/** Six weighted parts, out of 100. Returns null until the source has been tried, so "untested" never looks like "bad". */
export function scoreSource(s: SourceStats): SourceScore | null {
  if (!s.attempts) return null; const c = (n: number) => Math.max(0, Math.min(1, n)); const n = Math.max(1, s.listings);
  const parts: Record<string, [number, number, string]> = {
    volume: [20, c(Math.log1p(s.unique) / Math.log1p(100)), `${s.unique} unique adverts`],
    budget_relevance: [25, s.listings ? c((s.relevant / n) * 2) : 0, `${s.relevant} of ${s.listings} adverts match a project`],
    freshness: [15, s.listings ? c((s.fresh7d / n) * 1.25) * (1 - c(s.expired / n)) : 0, `${s.fresh7d} seen in the last 7 days, ${s.expired} expired`],
    reliability: [15, s.listings ? c(s.complete / n) * (1 - 0.5 * c(s.duplicates / n)) : 0, `${s.complete} with both rent and size, ${s.duplicates} duplicates`],
    coverage: [15, c(s.governorates / 6 + s.underservedGovernorates * 0.2), `${s.governorates} governorates, ${s.underservedGovernorates} of them under-researched`],
    access: [10, c(s.successes / s.attempts), `${s.successes} of ${s.attempts} collection attempts worked`],
  };
  const breakdown = Object.fromEntries(Object.entries(parts).map(([k, [max, v, evidence]]) => [k, { points: Math.round(max * v * 10) / 10, max, evidence }])); const score = Math.round(Object.values(breakdown).reduce((a, b) => a + b.points, 0));
  return { score, classification: sourceClass(score), breakdown, samples: s.listings };
}
export const sourceClass = (n: number) => (n >= 80 ? "high_priority" : n >= 65 ? "active" : n >= 50 ? "experimental" : "low_priority");
export const wilson = (ok: number, n: number): [number, number] => { if (!n) return [0, 1]; const z = 1.64, p = ok / n, d = 1 + (z * z) / n, m = p + (z * z) / (2 * n), e = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n)); return [Math.max(0, (m - e) / d), Math.min(1, (m + e) / d)]; };
/** An experiment is only called a success when its lower bound beats the baseline; "worse" needs the upper bound below it. */
export function judgeExperiment(i: { ok: number; n: number; baselineOk: number; baselineN: number; target: number }) {
  const rate = i.n ? i.ok / i.n : 0, base = i.baselineN ? i.baselineOk / i.baselineN : null; if (i.n < i.target) return { decision: "running" as const, rate, base, improvementPct: null };
  const [lo, hi] = wilson(i.ok, i.n); const improvementPct = base ? Math.round((rate / base - 1) * 1000) / 10 : null;
  return { decision: base == null ? ("inconclusive" as const) : lo > base ? ("keep" as const) : hi < base ? ("rollback" as const) : ("inconclusive" as const), rate, base, improvementPct };
}
