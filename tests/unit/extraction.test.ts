import { describe, expect, it } from "vitest";
import { classifyResult, detectPeriod, extractArea, extractPrice, normalizeListing, toMonthlyOmr } from "@/services/extract";
import { findPhone, fold, normalizePhone, trigramSimilarity } from "@/lib/text";

describe("monthly rent conversion", () => {
  it.each([[1200, "yearly", 100], [300, "quarterly", 100], [600, "semiannual", 100], [95, "monthly", 95]] as const)("%d OMR %s is %d a month", (a, p, m) => expect(toMonthlyOmr(a, "OMR", p)).toBe(m));
  it("never assumes a period, a currency or a price", () => { expect(toMonthlyOmr(100, "OMR", null)).toBeNull(); expect(toMonthlyOmr(100, "AED", "monthly")).toBeNull(); expect(toMonthlyOmr(null, "OMR", "monthly")).toBeNull(); expect(toMonthlyOmr(0, "OMR", "monthly")).toBeNull(); expect(toMonthlyOmr(10, "OMR", "daily")).toBeNull(); });
});
describe("reading adverts", () => {
  it.each([["Shop 100 OMR per month", 100, "monthly"], ["محل للإيجار ١٢٠ ريال عماني شهريا", 120, "monthly"], ["Rent RO 1,200 per year", 1200, "yearly"], ["محل ب 90 ر.ع", 90, null], ["OMR 85", 85, null]] as const)("%s", (t, amount, period) => { const p = extractPrice(t); expect(p.amount).toBe(amount); expect(p.period).toBe(period); });
  it("does not take a deposit for the rent", () => { expect(extractPrice("Deposit 200 OMR. Rent 90 OMR monthly").amount).toBe(90); expect(extractPrice("Deposit 200 OMR").amount).toBeNull(); });
  it("reads sizes", () => { expect(extractArea("30 sqm")).toBe(30); expect(extractArea("المساحة ٣٠ متر مربع")).toBe(30); expect(extractArea("shop 5 x 6 m")).toBe(30); expect(extractArea("323 sqft")).toBeCloseTo(30, 0); expect(extractArea("near the sea")).toBeNull(); });
  it("reads periods in both languages", () => { expect(detectPeriod("كل ثلاثة أشهر")).toBe("quarterly"); expect(detectPeriod("سنويا")).toBe("yearly"); expect(detectPeriod("nice shop")).toBeNull(); });
  it("tells adverts from other pages", () => { expect(classifyResult("https://a.example/property/700123", "Shop for rent in Sohar", "90 OMR").kind).toBe("listing"); expect(classifyResult("https://a.example/x", "Commercials Shops For Rent in Oman : Great Deals", "").kind).toBe("index"); expect(classifyResult("https://a.example/villa/888001", "Villa for rent", "5 bedrooms").kind).toBe("irrelevant"); expect(classifyResult("https://a.example/p/700124", "Shop for sale", "9000 OMR").kind).toBe("irrelevant"); });
});
describe("property normalization", () => {
  it("fills what is stated", () => { const n = normalizeListing({ url: "https://a.example/1", title: "Shop for rent in Sohar", description: "Ground floor, 30 sqm, 90 OMR per month. Call 9123 4567" }); expect(n).toMatchObject({ propertyType: "shop", monthlyRentOmr: 90, areaSqm: 30, features: { groundFloor: true }, missing: [] }); expect(n.phone).toContain("91234567"); });
  it("leaves the unknown empty and says so", () => { const n = normalizeListing({ url: "https://a.example/1", title: "Shop for rent", description: "RO 90" }); expect(n.monthlyRentOmr).toBeNull(); expect(n.originalPrice).toBe(90); expect(n.areaSqm).toBeNull(); expect(n.phone).toBeNull(); expect(n.flags).toContain("period_unspecified"); expect(n.missing).toEqual(["monthly_rent", "area", "phone"]); });
  it("flags prices that disagree or look wrong", () => { expect(normalizeListing({ url: "x", title: "Shop for rent", description: "90 OMR monthly", price: 900, currency: "OMR", period: "monthly" }).flags).toContain("price_conflict"); expect(normalizeListing({ url: "x", title: "Shop for rent 5 OMR monthly" }).flags).toContain("suspicious_low_rent"); });
});
describe("text helpers", () => {
  it("treats Arabic spellings alike", () => { expect(fold("إيجار")).toBe(fold("ايجار")); expect(trigramSimilarity("shop for rent in sohar", "shop for rent in sohar")).toBe(1); });
  it("reads Omani phone numbers only", () => { expect(normalizePhone("+968 9123 4567")).toBe(normalizePhone("91234567")); expect(findPhone("price 100 OMR")).toBeNull(); });
});
