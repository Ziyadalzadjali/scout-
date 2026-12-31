import type { ScoreComponent, ScoreCriterion } from "@/lib/db/schema";
export const COMPONENTS = ["commercial_activity", "customer_demand", "accessibility", "nearby_relevant", "operational", "rental_value"] as const;
export type Component = (typeof COMPONENTS)[number];
export type Weights = Record<Component, number>;
export const DEFAULT_WEIGHTS: Weights = { commercial_activity: 25, customer_demand: 20, accessibility: 15, nearby_relevant: 15, operational: 15, rental_value: 10 };
export type Grade = "A" | "B" | "C" | "unknown";
/** Counts and distances from map data. null means "not measured", which is different from zero. */
export type LocationFacts = {
  accuracy: "exact" | "street" | "neighborhood" | "wilayat" | "none";
  commercialCount1km: number | null; nearestAnchorM: number | null; demandCount5km: number | null; nearestDemandM: number | null;
  relevantCount3km: number | null; competitors3km: number | null; mappedParking500m: number | null; transit1km: number | null;
};
export type PropertyFacts = { monthlyRentOmr: number | null; areaSqm: number | null; propertyType: string | null; features: Record<string, unknown>; verified: Record<string, string>; medianRentPerSqm: number | null; comparables: number };
export type ProjectRules = { rentBudget: number; ceiling: number; targetArea: number; minArea: number; maxArea: number; propertyTypes: string[]; requiredInfrastructure: string[]; weights: Weights };

const clamp = (n: number) => Math.max(0, Math.min(1, n));
/** Diminishing returns: the 10th shop nearby matters more than the 100th. */
const saturate = (n: number, full: number) => clamp(Math.log1p(n) / Math.log1p(full));
const nearness = (m: number, near: number, far: number) => clamp((far - m) / (far - near));
type C = [key: string, label: string, share: number, value: number | null, grade: Grade, detail: string];

export function bucketFor(p: Pick<PropertyFacts, "monthlyRentOmr" | "areaSqm">, r: Pick<ProjectRules, "rentBudget" | "ceiling" | "minArea" | "maxArea">): string {
  if (p.monthlyRentOmr == null) return "unknown_rent"; if (p.monthlyRentOmr > r.ceiling) return "over_ceiling"; if (p.monthlyRentOmr > r.rentBudget) return "negotiation";
  return p.areaSqm != null && (p.areaSqm < r.minArea || p.areaSqm > r.maxArea) ? "size_mismatch" : "shortlist";
}
export function classify(score: number, provisional: boolean, coverage: number): string {
  let c = score >= 85 ? "excellent" : score >= 75 ? "strong" : score >= 65 ? "investigate" : score >= 50 ? "reserve" : "low";
  if (provisional && c === "excellent") c = "strong"; if (coverage < 50 && c === "strong") c = "investigate"; return c;
}
export function scoreProperty(p: PropertyFacts, l: LocationFacts, r: ProjectRules) {
  const locGrade: Grade = l.accuracy === "exact" || l.accuracy === "street" ? "B" : "C";
  const claim = (key: string): { v: boolean | null; g: Grade } => p.verified[key] != null ? { v: p.verified[key] === "yes", g: "A" } : typeof p.features[key] === "boolean" ? { v: p.features[key] as boolean, g: "C" } : { v: null, g: "unknown" };
  const yes = (c: { v: boolean | null }) => (c.v == null ? null : c.v ? 1 : 0);
  const parking = claim("parking"), road = claim("mainRoad"), ground = claim("groundFloor"), vent = claim("ventilation");
  const elecV = p.verified.electricity, elecF = p.features.electricity as string | undefined; const needs3 = r.requiredInfrastructure.includes("three_phase_power");
  const elec = elecV ? (elecV === "no" ? 0 : 1) : elecF ? (elecF === "three_phase" || !needs3 ? 1 : 0.6) : null;
  const parkingVal = parking.v != null ? yes(parking) : l.mappedParking500m != null && l.mappedParking500m > 0 ? 0.7 : null;
  const perSqm = p.monthlyRentOmr != null && p.areaSqm ? p.monthlyRentOmr / p.areaSqm : null;
  const sizeFit = p.areaSqm == null ? null : p.areaSqm < r.minArea || p.areaSqm > r.maxArea ? 0 : 1 - 0.4 * Math.abs(p.areaSqm - r.targetArea) / Math.max(r.targetArea - r.minArea, r.maxArea - r.targetArea, 1);
  const dir: Grade = p.verified.rent === "yes" ? "A" : "B";
  const m = (v: number | null, unit = "") => (v == null ? "not measured" : `${Math.round(v).toLocaleString("en")}${unit}`);
  const spec: Record<Component, C[]> = {
    commercial_activity: [
      ["density", "Businesses mapped within 1 km", 0.65, l.commercialCount1km == null ? null : saturate(l.commercialCount1km, 80), locGrade, m(l.commercialCount1km)],
      ["anchor", "Distance to nearest mall or market", 0.35, l.nearestAnchorM == null ? null : nearness(l.nearestAnchorM, 500, 5000), locGrade, m(l.nearestAnchorM, " m straight line")]],
    customer_demand: [
      ["demand_count", "Target-customer places within 5 km", 0.6, l.demandCount5km == null ? null : saturate(l.demandCount5km, 25), locGrade, m(l.demandCount5km)],
      ["demand_distance", "Distance to nearest target-customer place", 0.4, l.nearestDemandM == null ? null : nearness(l.nearestDemandM, 500, 6000), locGrade, m(l.nearestDemandM, " m straight line")]],
    accessibility: [
      ["parking", "Parking", 0.5, parkingVal, parking.v != null ? parking.g : parkingVal != null ? "C" : "unknown", parking.v != null ? (parking.g === "A" ? "verified by you" : "stated in the advert") : l.mappedParking500m ? "public parking mapped within 500 m" : "not stated"],
      ["main_road", "Main road frontage", 0.3, yes(road), road.g, road.v == null ? "not stated" : road.g === "A" ? "verified by you" : "stated in the advert"],
      ["transit", "Bus stops and delivery points within 1 km", 0.2, l.transit1km == null ? null : saturate(l.transit1km, 6), locGrade, m(l.transit1km)]],
    nearby_relevant: [
      ["relevant", "Relevant businesses within 3 km", 0.7, l.relevantCount3km == null ? null : saturate(l.relevantCount3km, 30), locGrade, m(l.relevantCount3km)],
      ["competition", "Known direct competitors within 3 km", 0.3, l.competitors3km == null ? null : clamp(1 - l.competitors3km / 4), "C", m(l.competitors3km)]],
    operational: [
      ["type", "Property type fits the business", 0.3, p.propertyType == null ? null : r.propertyTypes.includes(p.propertyType) ? 1 : ["office", "warehouse", "kiosk"].includes(p.propertyType) ? 0.35 : 0.5, p.verified.type ? "A" : "B", p.propertyType ?? "not stated"],
      ["size", "Size fits the target", 0.3, sizeFit, p.verified.area === "yes" ? "A" : "B", p.areaSqm == null ? "not stated" : `${p.areaSqm} m²`],
      ["ground", "Ground floor access", 0.15, yes(ground), ground.g, ground.v == null ? "not stated" : ground.v ? "yes" : "no"],
      ["power", "Electricity supply", 0.15, elec, elecV ? "A" : elecF ? "C" : "unknown", elecV ?? elecF ?? "not stated"],
      ["ventilation", "Ventilation", 0.1, yes(vent), vent.g, vent.v == null ? "not stated" : vent.v ? "yes" : "no"]],
    rental_value: [
      ["budget", "Rent against your budget", 0.6, p.monthlyRentOmr == null ? null : p.monthlyRentOmr <= r.rentBudget ? 0.5 + 0.5 * clamp((r.rentBudget - p.monthlyRentOmr) / (r.rentBudget * 0.4)) : 0.5 * clamp((r.ceiling - p.monthlyRentOmr) / Math.max(1, r.ceiling - r.rentBudget)), dir, p.monthlyRentOmr == null ? "monthly rent unknown" : `${p.monthlyRentOmr} OMR of ${r.rentBudget} OMR`],
      ["market", "Rent per m² against similar adverts", 0.4, perSqm == null || p.medianRentPerSqm == null || p.comparables < 5 ? null : clamp(1 - (perSqm / p.medianRentPerSqm - 0.6) / 0.9), "B", perSqm == null ? "rent or size unknown" : p.comparables < 5 ? `only ${p.comparables} comparable adverts, 5 needed` : `${perSqm.toFixed(1)} against a median of ${p.medianRentPerSqm!.toFixed(1)} OMR/m²`]],
  };
  const components: ScoreComponent[] = COMPONENTS.map((name) => {
    const w = r.weights[name]; const criteria: ScoreCriterion[] = spec[name].map(([key, label, share, value, grade, detail]) => ({ key, label, max: round1(w * share), points: value == null ? null : round1(w * share * clamp(value)), grade: value == null ? "unknown" : grade, detail }));
    const low = criteria.reduce((s, c) => s + (c.points ?? 0), 0); const open = criteria.reduce((s, c) => s + (c.points == null ? c.max : 0), 0);
    return { component: name, weight: w, low: round1(low), high: round1(low + open), expected: round1(low + open / 2), grade: gradeOf(criteria), criteria };
  });
  const sum = (k: "low" | "high" | "expected") => components.reduce((s, c) => s + c[k], 0); const total = components.reduce((s, c) => s + c.weight, 0) || 1; const pct = (n: number) => Math.max(0, Math.min(100, Math.round((n / total) * 100)));
  const all = components.flatMap((c) => c.criteria); const known = all.reduce((s, c) => s + (c.points == null ? 0 : c.max), 0); const coverage = Math.round((known / total) * 100);
  const provisional = coverage < 85; const scoreLow = pct(sum("low")), scoreHigh = Math.max(scoreLow, pct(sum("high"))); const score = Math.min(scoreHigh, Math.max(scoreLow, pct(sum("expected"))));
  return { scoreLow, score, scoreHigh, provisional, coveragePct: Math.min(100, coverage), confidence: gradeOf(all), classification: classify(score, provisional, coverage), bucket: bucketFor(p, r), components };
}
const round1 = (n: number) => Math.round(n * 100) / 100;
/** A and B need most of the weight to be measured; a few good facts cannot hide what is missing. */
export function gradeOf(criteria: Pick<ScoreCriterion, "max" | "points" | "grade">[]): Grade {
  const total = criteria.reduce((s, c) => s + c.max, 0); if (!total) return "unknown";
  const share = (g: Grade[]) => criteria.filter((c) => c.points != null && g.includes(c.grade)).reduce((s, c) => s + c.max, 0) / total;
  if (share(["A", "B", "C"]) < 0.35) return "unknown"; if (share(["A"]) >= 0.6 && share(["A", "B", "C"]) >= 0.85) return "A"; if (share(["A", "B"]) >= 0.6) return "B"; return "C";
}
