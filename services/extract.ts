import { cleanText, findPhone, fold, westernDigits } from "@/lib/text";
import { listingIdFromUrl } from "@/lib/url";

export type Period = "daily" | "weekly" | "monthly" | "quarterly" | "semiannual" | "yearly";
const NUM = "(\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,3})?|\\d+(?:\\.\\d{1,3})?)";
const CUR = "(?:omr|o\\.m\\.r\\.?|r\\.?\\s?o\\.?(?![a-z])|rials?|riyals?|ر\\.?\\s?ع\\.?|ريالات|ريالا|ريال(?:\\s*عماني)?)";
const toNum = (s: string) => Number(s.replace(/,/g, ""));
const PERIODS: [Period, RegExp][] = [
  ["semiannual", /(every|per)\s*(6|six)\s*months|semi[- ]?annual|نصف سنوي|كل ست[هة] اشهر|كل 6 اشهر/i],
  ["quarterly", /quarterly|per quarter|every\s*(3|three)\s*months|ربع سنوي|كل ثلاث[هة]? اشهر|كل 3 اشهر/i],
  ["monthly", /monthly|per month|\/\s*(month|mo)\b|\bp\.?m\.?\b|a month|شهري|بالشهر|في الشهر|للشهر|\/\s*شهر/i],
  ["yearly", /yearly|annual(ly)?|per (year|annum)|\/\s*(year|yr)\b|\bp\.?a\.?\b|a year|سنوي|بالسنه|بالسنة|في السنه|في السنة|\/\s*سنه/i],
  ["weekly", /weekly|per week|\/\s*week|اسبوعي/i],
  ["daily", /daily|per (day|night)|\/\s*(day|night)|يومي|لليوم|لليله/i],
];
export function detectPeriod(text: string): Period | null {
  const t = westernDigits(text).replace(/[أإآ]/g, "ا"); for (const [p, re] of PERIODS) if (re.test(t)) return p; return null;
}
const MONTHS: Record<Period, number | null> = { daily: null, weekly: null, monthly: 1, quarterly: 3, semiannual: 6, yearly: 12 };
/** Monthly OMR, or null when the period is unknown or a short let that has no honest monthly equivalent. */
export function toMonthlyOmr(amount: number | null, currency: string | null, period: Period | null): number | null {
  if (amount == null || !(amount > 0) || currency !== "OMR" || !period) return null;
  const m = MONTHS[period]; return m ? Math.round((amount / m) * 1000) / 1000 : null;
}
export type PriceFacts = { amount: number | null; currency: string | null; period: Period | null; ambiguous: boolean };
export function extractPrice(text: string): PriceFacts {
  const t = westernDigits(text);
  const hits: { amount: number; at: number; end: number }[] = [];
  for (const re of [new RegExp(`${NUM}\\s*${CUR}`, "gi"), new RegExp(`(?<![a-z])${CUR}\\s*:?\\s*${NUM}`, "gi")])
    for (const m of t.matchAll(re)) { const a = toNum(m[1]); if (a > 0 && a < 1_000_000) hits.push({ amount: a, at: m.index, end: m.index + m[0].length }); }
  if (!hits.length) return { amount: null, currency: null, period: null, ambiguous: false };
  const near = (h: { at: number; end: number }) => t.slice(Math.max(0, h.at - 28), h.end + 28);
  const ancillary = /deposit|insurance|commission|electric|service|تامين|تأمين|عموله|عمولة|كهرباء|خدمات/i;
  // Only words since the last number or sentence break describe this price.
  const rents = hits.filter((h) => !ancillary.test(t.slice(Math.max(0, h.at - 22), h.at).split(/[\d.,;\n،؛]/).pop()!));
  const pool = rents.length ? rents : []; if (!pool.length) return { amount: null, currency: null, period: null, ambiguous: false };
  const withPeriod = pool.filter((h) => detectPeriod(near(h))); const pick = (withPeriod[0] ?? pool.sort((a, b) => a.at - b.at)[0]);
  // One price in the text: a period stated anywhere in it applies. Several prices: only trust wording next to the price.
  const amounts = new Set(pool.map((h) => h.amount));
  return { amount: pick.amount, currency: "OMR", period: detectPeriod(near(pick)) ?? (amounts.size === 1 ? detectPeriod(t) : null), ambiguous: amounts.size > 1 };
}
export function extractArea(text: string): number | null {
  const t = westernDigits(text); const ok = (n: number) => (n >= 3 && n <= 20_000 ? Math.round(n * 100) / 100 : null);
  const dims = t.match(/(\d{1,2}(?:\.\d+)?)\s*(?:m|متر|م)?\s*(?:x|×|\*|في)\s*(\d{1,2}(?:\.\d+)?)\s*(?:m\b|meters?|metres?|متر|امتار|أمتار|م(?![\u0600-\u06ff]))/i);
  const sq = t.match(new RegExp(`${NUM}\\s*(?:sq\\.?\\s?m(?:eters?|etres?|trs?|t)?\\b|sqm|m2\\b|m²|square met(?:er|re)s?|متر\\s*مربع|م2|م²|م\\^2)`, "i")); if (sq) return ok(toNum(sq[1]));
  const ft = t.match(new RegExp(`${NUM}\\s*(?:sq\\.?\\s?f(?:ee)?t\\b|sqft|ft2|ft²|square feet)`, "i")); if (ft) return ok(toNum(ft[1]) * 0.09290304);
  if (dims) return ok(Number(dims[1]) * Number(dims[2]));
  const ar = t.match(new RegExp(`(?:مساح[ةه]\\S*|area|size)\\s*:?\\s*${NUM}\\s*(?:متر|م(?![\\u0600-\\u06ff])|m\\b|meters?)`, "i")); return ar ? ok(toNum(ar[1])) : null;
}
const TYPES: [string, RegExp][] = [
  ["shared_space", /shared (workshop|space|commercial)|co-?working|مساح[هة] (عمل )?مشترك/i], ["workshop", /\bworkshops?\b|\bgarage\b|ورش[هة]/i],
  ["industrial_unit", /industrial (unit|space)|light industrial|وحد[هة] صناعي|صناعي[هة]/i], ["warehouse", /warehouse|\bstore for rent|مخزن|مستودع/i],
  ["showroom", /show\s?rooms?|معرض|معارض/i], ["kiosk", /\bkiosk|كشك/i], ["shop", /\bshops?\b|retail|\bstore\b|محل|محلات|دكان/i], ["office", /\boffices?\b|مكتب|مكاتب/i],
  ["commercial_unit", /commercial (unit|space|room|property|place)|مساح[هة] تجاري|غرف[هة] تجاري|وحد[هة] تجاري|عقار تجاري/i],
];
const RESIDENTIAL = /\b(apartment|flat|villa|studio|bedrooms?|\d\s?bhk|bhk|house for|penthouse|townhouse)\b|شق[هة]|شقق|فيلا|فلل|استوديو|غرفتين وصال|سكن (عوائل|عزاب)/i;
export const detectType = (text: string): string | null => TYPES.find(([, re]) => re.test(text))?.[0] ?? null;

export function detectFeatures(text: string): Record<string, unknown> {
  const f: Record<string, unknown> = {}; const has = (re: RegExp) => re.test(text);
  if (has(/ground floor|street level|دور ارضي|الدور الأرضي|الدور الارضي|الطابق الأرضي|الطابق الارضي|أرضي/i)) f.groundFloor = true;
  if (has(/no parking|لا يوجد مواقف/i)) f.parking = false; else if (has(/parking|car park|مواقف|موقف سيارات/i)) f.parking = true;
  if (has(/three[- ]phase|3[- ]phase|ثلاث[هة] فاز|3 فاز|ثري فيز/i)) f.electricity = "three_phase"; else if (has(/electricity (included|connected|available)|شامل الكهرباء|كهرباء متوفر/i)) f.electricity = "available";
  if (has(/ventilat|exhaust|تهوي[هة]/i)) f.ventilation = true;
  if (has(/air[- ]?condition|\bA\/?C\b|مكيف|تكييف/i)) f.airConditioning = true;
  if (has(/bathroom|toilet|دور[هة] مياه|حمام/i)) f.toilet = true;
  if (has(/main road|main street|شارع رئيسي|الشارع العام|الشارع الرئيسي/i)) f.mainRoad = true;
  if (has(/key money|transfer fee|خلو|تنازل/i)) f.keyMoney = true;
  return f;
}
export type RawListing = { url: string; title: string; description?: string | null; price?: number | null; currency?: string | null; period?: string | null; areaSqm?: number | null; locationText?: string | null; lat?: number | null; lng?: number | null; phone?: string | null; advertiser?: string | null; publishedAt?: string | null; images?: string[]; type?: string | null };
/** Tells a single advert from a results page or something unrelated. */
export function classifyResult(url: string, title: string, description: string): { kind: "listing" | "index" | "irrelevant"; reason: string } {
  const text = `${title} ${description}`; const commercial = detectType(text);
  const forRent = /rent|lease|to let|ايجار|إيجار|تاجير|تأجير|تنازل/i.test(text);
  if (/for sale|للبيع/i.test(title) && !/rent|lease|ايجار|إيجار/i.test(title)) return { kind: "irrelevant", reason: "For sale, not for rent" };
  if (!commercial || !forRent) return { kind: "irrelevant", reason: "Not a commercial rental" };
  if (RESIDENTIAL.test(title) && !/shop|commercial|محل|تجاري/i.test(title)) return { kind: "irrelevant", reason: "Residential" };
  if (/wanted|looking for|required|مطلوب/i.test(title)) return { kind: "irrelevant", reason: "Someone looking for a property" };
  const indexish = /great deals|\b\d[\d,]*\+?\s+(commercial|propert|shops?|retail|عقار|محل)|properties (for|to)|\b(shops|offices|warehouses|showrooms)\b.*\b(for|to) (rent|let)\b.*\b(in|:)\b|المحلات للإيجار في|^\(?[\d,]+\)?\s/i.test(title);
  const id = listingIdFromUrl(url);
  if (id) return { kind: "listing", reason: "Advert URL with its own ID" };
  if (indexish) return { kind: "index", reason: "Page that lists many adverts" };
  return extractPrice(text).amount != null || extractArea(text) != null || findPhone(text) ? { kind: "listing", reason: "Has advert details" } : { kind: "index", reason: "No advert details found" };
}
export type NormalizedListing = { title: string; description: string | null; propertyType: string | null; originalPrice: number | null; currency: string | null; paymentPeriod: Period | null; monthlyRentOmr: number | null; areaSqm: number | null; phone: string | null; advertiserName: string | null; advertiserType: string | null; publishedAt: Date | null; features: Record<string, unknown>; flags: string[]; missing: string[]; locationText: string };
export function normalizeListing(raw: RawListing, now = new Date()): NormalizedListing {
  const title = cleanText(raw.title, 300), description = cleanText(raw.description, 6000) || null; const text = `${title} . ${description ?? ""}`;
  const fromText = extractPrice(text); const structured = raw.price != null && Number.isFinite(raw.price) && raw.price > 0;
  const price: PriceFacts = structured ? { amount: raw.price!, currency: raw.currency?.toUpperCase() ?? null, period: raw.period ? detectPeriod(raw.period) : detectPeriod(text), ambiguous: false } : fromText;
  const flags: string[] = [], missing: string[] = [];
  if (structured && fromText.amount != null && Math.abs(fromText.amount - raw.price!) > 0.5 && !fromText.ambiguous) flags.push("price_conflict");
  if (price.ambiguous) flags.push("several_prices");
  const area = raw.areaSqm != null && raw.areaSqm > 0 ? raw.areaSqm : extractArea(text); const monthly = toMonthlyOmr(price.amount, price.currency, price.period);
  if (monthly != null && monthly < 15) flags.push("suspicious_low_rent"); if (monthly != null && area && monthly / area > 60) flags.push("suspicious_high_rent");
  if (price.amount != null && !price.period) flags.push("period_unspecified");
  const phone = raw.phone ? findPhone(raw.phone) : findPhone(text); const published = raw.publishedAt ? new Date(raw.publishedAt) : null;
  const propertyType = detectType(`${title} ${raw.type ?? ""}`) ?? detectType(text);
  for (const [k, v] of [["monthly_rent", monthly], ["area", area], ["phone", phone], ["property_type", propertyType]] as const) if (v == null) missing.push(k);
  return { title, description, propertyType, originalPrice: price.amount, currency: price.currency, paymentPeriod: price.period, monthlyRentOmr: monthly, areaSqm: area, phone, advertiserName: cleanText(raw.advertiser, 160) || null,
    advertiserType: /من المالك|direct(ly)? (from )?owner|owner direct|no (agents|commission)|بدون (وسيط|عموله|عمولة)/i.test(text) ? "owner" : /real estate|agency|broker|عقارات|وسيط/i.test(`${raw.advertiser ?? ""} ${text}`) ? "agency" : null,
    publishedAt: published && !Number.isNaN(+published) && published <= now ? published : null, features: detectFeatures(text), flags, missing, locationText: fold(`${raw.locationText ?? ""} ${title} ${description ?? ""}`) };
}
