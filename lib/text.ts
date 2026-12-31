const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩", FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
export const westernDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d))).replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d))).replace(/٫/g, ".").replace(/٬/g, ",");

/** Fold Arabic letter variants, diacritics and Latin accents so spelling variants compare equal. */
export function fold(s: string): string {
  return westernDigits(s).normalize("NFKD").replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640\u200e\u200f\u202a-\u202e]/g, "").toLowerCase()
    .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/[‘’ʻʼ'`´]/g, "")
    .replace(/[^\p{L}\p{N}.]+/gu, " ").replace(/\s+/g, " ").trim();
}
export const hasArabic = (s: string) => /[\u0600-\u06ff]/.test(s);
export const slugify = (s: string) => fold(s).replace(/\./g, "").replace(/\s+/g, "-").slice(0, 80);
export function trigramSimilarity(a: string, b: string): number {
  const grams = (s: string) => { const p = `  ${fold(s)} `; const g = new Set<string>(); for (let i = 0; i < p.length - 2; i++) g.add(p.slice(i, i + 3)); return g; };
  const x = grams(a), y = grams(b); let n = 0; for (const t of x) if (y.has(t)) n++;
  return x.size + y.size - n === 0 ? 0 : n / (x.size + y.size - n);
}
/** Omani numbers become +968XXXXXXXX. Anything that is not clearly a phone number becomes null. */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = westernDigits(raw).replace(/[^\d+]/g, "").replace(/^\+/, "").replace(/^00/, "");
  if (d.startsWith("968") && d.length === 11) d = d.slice(3);
  return /^[279]\d{7}$/.test(d) ? `+968${d}` : null;
}
export function findPhone(text: string): string | null {
  for (const m of westernDigits(text).matchAll(/(?<!\d)(?:(?:\+|00)?968[\s-]?)?[279]\d{3}[\s-]?\d{4}(?!\d)/g)) { const p = normalizePhone(m[0]); if (p) return p; }
  return null;
}
/** Strips control characters and markup from untrusted text before it is stored or shown. */
export function cleanText(s: string | null | undefined, max = 4000): string {
  return (s ?? "").replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]*>/g, " ").replace(/&(nbsp|#160);/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&#x27;/gi, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b\u2060\ufeff\u202a-\u202e\u2066-\u2069]/g, "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
