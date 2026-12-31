import { describe, expect, it } from "vitest";
import { compareListings, type DedupeItem } from "@/services/dedupe";
import { analyzeFinance, DEFAULT_FINANCE } from "@/services/finance";
import { negotiate } from "@/services/negotiation";
import { bucketFor, classify, DEFAULT_WEIGHTS, scoreProperty, type LocationFacts, type ProjectRules, type PropertyFacts } from "@/services/scoring";
import { judgeExperiment, scoreSource, sourceClass, type SourceStats } from "@/services/source-quality";

const rules: ProjectRules = { rentBudget: 100, ceiling: 130, targetArea: 30, minArea: 20, maxArea: 40, propertyTypes: ["shop", "workshop"], requiredInfrastructure: [], weights: DEFAULT_WEIGHTS };
const good: PropertyFacts = { monthlyRentOmr: 80, areaSqm: 30, propertyType: "shop", features: { parking: true, mainRoad: true, groundFloor: true, ventilation: true, electricity: "three_phase" }, verified: {}, medianRentPerSqm: 4, comparables: 12 };
const busy: LocationFacts = { accuracy: "exact", commercialCount1km: 120, nearestAnchorM: 200, demandCount5km: 60, nearestDemandM: 300, relevantCount3km: 30, competitors3km: 0, mappedParking500m: 5, transit1km: 6 };
const unknown: LocationFacts = { accuracy: "none", commercialCount1km: null, nearestAnchorM: null, demandCount5km: null, nearestDemandM: null, relevantCount3km: null, competitors3km: null, mappedParking500m: null, transit1km: null };

describe("budget filtering", () => {
  it.each([[100, "shortlist"], [100.5, "negotiation"], [130, "negotiation"], [130.01, "over_ceiling"], [null, "unknown_rent"]] as const)("%s OMR goes to %s", (rent, b) => expect(bucketFor({ monthlyRentOmr: rent, areaSqm: 30 }, rules)).toBe(b));
  it("separates the wrong size", () => { expect(bucketFor({ monthlyRentOmr: 80, areaSqm: 90 }, rules)).toBe("size_mismatch"); expect(bucketFor({ monthlyRentOmr: 80, areaSqm: null }, rules)).toBe("shortlist"); });
});
describe("property scoring", () => {
  it("adds up to 100 and rewards better places", () => { expect(Object.values(DEFAULT_WEIGHTS).reduce((a, b) => a + b)).toBe(100); const a = scoreProperty(good, busy, rules), b = scoreProperty(good, { ...busy, commercialCount1km: 2, demandCount5km: 1, relevantCount3km: 0 }, rules); expect(a.score).toBeGreaterThan(b.score); expect(a.score).toBeLessThanOrEqual(100); });
  it("does not give strong confidence to missing evidence", () => { const x = scoreProperty({ ...good, areaSqm: null, features: {}, medianRentPerSqm: null, comparables: 0 }, unknown, rules); expect(x.provisional).toBe(true); expect(["C", "unknown"]).toContain(x.confidence); expect(x.scoreHigh).toBeGreaterThan(x.scoreLow); expect(["excellent", "strong"]).not.toContain(x.classification); });
  it("uses the agreed bands", () => { expect([90, 80, 70, 55, 20].map((n) => classify(n, false, 100))).toEqual(["excellent", "strong", "investigate", "reserve", "low"]); expect(classify(95, true, 100)).toBe("strong"); expect(classify(80, true, 30)).toBe("investigate"); });
});
describe("duplicates", () => {
  const a: DedupeItem = { title: "Shop for rent in Sohar", description: "Ground floor shop on the main road", phone: "+96891234567", monthlyRentOmr: 90, originalPrice: 90, areaSqm: 30, wilayatId: "w1", areaId: "a1", propertyType: "shop" };
  it("joins a clear repeat", () => expect(compareListings(a, { ...a }).verdict).toBe("same"));
  it("asks a person when it is not sure", () => expect(compareListings(a, { ...a, phone: null }).verdict).not.toBe("same"));
  it("never joins different places or sizes", () => { expect(compareListings(a, { ...a, wilayatId: "w2" }).verdict).toBe("different"); expect(compareListings(a, { ...a, areaSqm: 60 }).verdict).toBe("different"); });
});
describe("source quality", () => {
  const s: SourceStats = { listings: 100, relevant: 60, unique: 95, duplicates: 5, expired: 2, attempts: 10, successes: 10, fresh7d: 90, complete: 90, governorates: 8, underservedGovernorates: 2 };
  it("scores good and poor sources apart, and leaves the untested without a score", () => { expect(scoreSource(s)!.score).toBeGreaterThanOrEqual(80); expect(scoreSource({ ...s, listings: 0, relevant: 0, unique: 0, complete: 0, fresh7d: 0, governorates: 0, underservedGovernorates: 0, successes: 1 })!.score).toBeLessThan(50); expect(scoreSource({ ...s, attempts: 0 })).toBeNull(); expect([80, 65, 50, 49].map(sourceClass)).toEqual(["high_priority", "active", "experimental", "low_priority"]); });
  it("claims an improvement only with evidence", () => { expect(judgeExperiment({ ok: 5, n: 10, baselineOk: 10, baselineN: 100, target: 20 }).decision).toBe("running"); expect(judgeExperiment({ ok: 15, n: 20, baselineOk: 10, baselineN: 100, target: 20 }).decision).toBe("keep"); expect(judgeExperiment({ ok: 0, n: 40, baselineOk: 50, baselineN: 100, target: 20 }).decision).toBe("rollback"); expect(judgeExperiment({ ok: 3, n: 20, baselineOk: 10, baselineN: 100, target: 20 }).decision).toBe("inconclusive"); expect(judgeExperiment({ ok: 20, n: 20, baselineOk: 0, baselineN: 0, target: 20 }).decision).toBe("inconclusive"); });
});
describe("money", () => {
  it("works out costs and break-even", () => { const f = analyzeFinance({ monthlyRentOmr: 100, depositOmr: null, commissionOmr: null, serviceChargesOmr: null }, { ...DEFAULT_FINANCE, grossMarginPct: 50, revenueBase: 1000 }); expect(f.annualRent).toBe(1200); expect(f.startup.deposit).toBe(100); expect(f.breakEvenRevenue).toBeCloseTo(f.monthlyFixed * 2, 2); expect(f.scenarios.base!.rentPctOfRevenue).toBe(10); expect(f.scenarios.best).toBeNull(); });
  it("never plans an offer above the ceiling", () => { const n = negotiate({ rent: 125, budget: 100, ceiling: 130, areaSqm: 30, comparablesPerSqm: [3, 3.2, 3.5, 4], priceHistory: [140, 125], daysListed: 60 }); for (const v of Object.values(n)) if (typeof v === "number" && v > 20) expect(v).toBeLessThanOrEqual(130); });
});
