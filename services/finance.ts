import type { FinanceAssumptions } from "@/lib/db/schema";
export const DEFAULT_FINANCE: FinanceAssumptions = { depositMonths: 1, commissionMonths: 1, electricityMonthly: 25, internetMonthly: 25, waterMonthly: 5, coolingMonthly: 15, ventilationSetup: 80, shopPreparation: 300, maintenanceMonthly: 10, licensingAnnual: 150, deliveryMonthly: 20, otherFixedMonthly: 0, grossMarginPct: 55, workingDaysPerMonth: 26, revenueBest: null, revenueBase: null, revenueWorst: null };
const r3 = (n: number) => Math.round(n * 1000) / 1000;
export type FinanceInput = { monthlyRentOmr: number; depositOmr: number | null; commissionOmr: number | null; serviceChargesOmr: number | null };
/** Every number except the advertised rent, deposit and commission comes from assumptions the user can edit. */
export function analyzeFinance(p: FinanceInput, a: FinanceAssumptions) {
  const deposit = p.depositOmr ?? p.monthlyRentOmr * a.depositMonths, commission = p.commissionOmr ?? p.monthlyRentOmr * a.commissionMonths;
  const lines = { rent: p.monthlyRentOmr, serviceCharges: p.serviceChargesOmr ?? 0, electricity: a.electricityMonthly, cooling: a.coolingMonthly, water: a.waterMonthly, internet: a.internetMonthly, maintenance: a.maintenanceMonthly, licensing: a.licensingAnnual / 12, delivery: a.deliveryMonthly, other: a.otherFixedMonthly };
  const monthlyFixed = Object.values(lines).reduce((s, n) => s + n, 0); const margin = a.grossMarginPct / 100;
  const breakEven = margin > 0 ? monthlyFixed / margin : null;
  const scenario = (revenue: number | null) => revenue == null ? null : { revenue: r3(revenue), grossProfit: r3(revenue * margin), afterFixedCosts: r3(revenue * margin - monthlyFixed), rentPctOfRevenue: revenue > 0 ? Math.round((p.monthlyRentOmr / revenue) * 1000) / 10 : null };
  return {
    startup: { deposit: r3(deposit), commission: r3(commission), firstRent: p.monthlyRentOmr, preparation: a.shopPreparation, ventilation: a.ventilationSetup, licensing: a.licensingAnnual, total: r3(deposit + commission + p.monthlyRentOmr + a.shopPreparation + a.ventilationSetup + a.licensingAnnual) },
    monthly: Object.fromEntries(Object.entries(lines).map(([k, v]) => [k, r3(v)])), monthlyFixed: r3(monthlyFixed), annualRent: r3(p.monthlyRentOmr * 12), annualOccupancy: r3((p.monthlyRentOmr + lines.serviceCharges + lines.electricity + lines.cooling + lines.water + lines.maintenance) * 12),
    breakEvenRevenue: breakEven == null ? null : r3(breakEven), requiredDailySales: breakEven == null || !a.workingDaysPerMonth ? null : r3(breakEven / a.workingDaysPerMonth),
    scenarios: { best: scenario(a.revenueBest), base: scenario(a.revenueBase), worst: scenario(a.revenueWorst) },
    fromAdvert: ["rent", ...(p.depositOmr != null ? ["deposit"] : []), ...(p.commissionOmr != null ? ["commission"] : []), ...(p.serviceChargesOmr != null ? ["serviceCharges"] : [])],
  };
}
export type FinanceResult = ReturnType<typeof analyzeFinance>;
