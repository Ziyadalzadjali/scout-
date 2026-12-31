export const median = (xs: number[]): number | null => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export type NegotiationInput = { rent: number; budget: number; ceiling: number; areaSqm: number | null; comparablesPerSqm: number[]; priceHistory: number[]; daysListed: number };
/** Suggests an opening and target offer from evidence we hold. Never proposes a number above the approved budget. */
export function negotiate(i: NegotiationInput) {
  const signals: { key: string; detail: string; discount: number }[] = []; const med = i.comparablesPerSqm.length >= 5 ? median(i.comparablesPerSqm) : null;
  if (med && i.areaSqm) { const over = i.rent / i.areaSqm / med - 1; if (over > 0.05) signals.push({ key: "above_market", detail: `${Math.round(over * 100)}% above the median of ${i.comparablesPerSqm.length} similar adverts`, discount: Math.min(0.15, over / 2) }); else signals.push({ key: "at_market", detail: `At or below the median of ${i.comparablesPerSqm.length} similar adverts`, discount: 0 }); }
  const peak = Math.max(i.rent, ...i.priceHistory); if (peak > i.rent) signals.push({ key: "price_reduced", detail: `Already reduced from ${peak} to ${i.rent} OMR`, discount: 0.04 });
  if (i.daysListed >= 60) signals.push({ key: "long_listed", detail: `Seen for ${i.daysListed} days`, discount: 0.08 }); else if (i.daysListed >= 30) signals.push({ key: "listed_month", detail: `Seen for ${i.daysListed} days`, discount: 0.04 });
  const discount = Math.min(0.25, 0.05 + signals.reduce((s, x) => s + x.discount, 0)); const round5 = (n: number) => Math.max(5, Math.floor(n / 5) * 5);
  const target = Math.min(i.budget, round5(i.rent * (1 - discount))); const opening = Math.min(target, round5(target * 0.92)); const gap = Math.max(0, 1 - i.budget / i.rent);
  return { target, opening, discountNeededPct: Math.round(gap * 1000) / 10, expectedDiscountPct: Math.round(discount * 1000) / 10, likelihood: i.rent <= i.budget ? "within_budget" : gap <= discount ? "plausible" : gap <= discount + 0.1 ? "difficult" : "unlikely", signals, evidenceGrade: med ? "B" : "C" };
}
const Q: Record<string, { en: string; ar: string }> = {
  rent: { en: "What is the monthly rent, and is it paid monthly, quarterly or yearly?", ar: "كم الإيجار الشهري، وهل الدفع شهري أم ربع سنوي أم سنوي؟" },
  area: { en: "What is the exact floor area in square meters?", ar: "كم المساحة الفعلية بالمتر المربع؟" },
  deposit: { en: "Is there a deposit, commission or key money?", ar: "هل يوجد تأمين أو عمولة أو خلو؟" },
  parking: { en: "How many parking spaces can customers use?", ar: "كم عدد المواقف المتاحة للزبائن؟" },
  electricity: { en: "What electrical load is available, and is three-phase power possible?", ar: "ما هو الحمل الكهربائي المتوفر، وهل يمكن توفير كهرباء ثلاثية الأطوار؟" },
  ventilation: { en: "Can I install an exhaust fan or ventilation duct?", ar: "هل يمكن تركيب مروحة شفط أو مجرى تهوية؟" },
  groundFloor: { en: "Is the unit on the ground floor with direct street access?", ar: "هل المحل في الدور الأرضي وله مدخل مباشر من الشارع؟" },
  licensing: { en: "Is the unit registered for commercial use, and which activities does the municipality allow there?", ar: "هل المحل مسجل للاستخدام التجاري، وما الأنشطة التي تسمح بها البلدية فيه؟" },
  available: { en: "Is it still available, and from what date?", ar: "هل المحل ما زال متاحاً، ومن أي تاريخ؟" },
  contract: { en: "What is the minimum contract period, and can the rent increase on renewal?", ar: "ما هي أقل مدة للعقد، وهل يزيد الإيجار عند التجديد؟" },
};
export function landlordQuestions(p: { monthlyRentOmr: number | null; areaSqm: number | null; features: Record<string, unknown> }) {
  const k = ["available", ...(p.monthlyRentOmr == null ? ["rent"] : []), ...(p.areaSqm == null ? ["area"] : []), "deposit", ...["parking", "electricity", "ventilation", "groundFloor"].filter((x) => p.features[x] == null), "licensing", "contract"]; return k.map((x) => Q[x]);
}
export function draftMessage(d: { business: { en: string; ar: string }; targetArea: number; budget: number; propertyTitle?: string | null; offer?: number | null }) {
  if (d.propertyTitle) return {
    en: `Hello, I am interested in your advert "${d.propertyTitle}". I need a space of about ${d.targetArea} square meters for a ${d.business.en} business. Is it still available?${d.offer ? ` Would you consider ${d.offer} OMR per month for a one-year contract?` : ""} When could I visit? Thank you.`,
    ar: `السلام عليكم، أنا مهتم بإعلانكم "${d.propertyTitle}". أحتاج مساحة حوالي ${d.targetArea} متر مربع لمشروع ${d.business.ar}. هل ما زال متاحاً؟${d.offer ? ` وهل يمكن أن يكون الإيجار ${d.offer} ريال عماني شهرياً بعقد لمدة سنة؟` : ""} ومتى يمكنني زيارة المكان؟ شكراً لكم.` };
  return {
    en: `Hello, I am looking for a small commercial shop or workshop of approximately ${d.targetArea} square meters, with a monthly rental budget of ${d.budget} OMR, for a ${d.business.en} business. Do you have any suitable available properties?`,
    ar: `السلام عليكم، أبحث عن محل تجاري صغير أو ورشة بمساحة ${d.targetArea} متر مربع تقريباً، وبميزانية إيجار شهرية ${d.budget} ريال عماني، لمشروع ${d.business.ar}. هل لديكم عقارات مناسبة متاحة؟` };
}
