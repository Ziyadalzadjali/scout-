import type { Lang, T } from "./i18n";
const loc = (l: Lang) => (l === "ar" ? "ar-OM-u-nu-latn" : "en-GB"); const tz = "Asia/Muscat"; type D = Date | string | null | undefined;
export const fmtDate = (d: D, l: Lang) => (d ? new Intl.DateTimeFormat(loc(l), { timeZone: tz, day: "numeric", month: "short", year: "numeric" }).format(new Date(d)) : "");
export const fmtTime = (d: D, l: Lang) => (d ? new Intl.DateTimeFormat(loc(l), { timeZone: tz, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(d)) : "");
export const fmtNum = (n: number | null | undefined, digits = 0) => (n == null ? "" : n.toLocaleString("en", { maximumFractionDigits: digits }));
export const omr = (n: number | null | undefined, t: T, digits = 0) => (n == null ? t("Not known") : `${fmtNum(n, digits)} ${t("OMR")}`);
export const usd = (n: number) => `$${n.toFixed(n && n < 1 ? 3 : 2)}`; export const pct = (n: number | null | undefined, t: T) => (n == null ? t("Not enough data") : `${Math.round(n * 100)}%`);
export const ms = (n: number | null | undefined) => (n == null ? "" : n < 1000 ? `${n} ms` : n < 60000 ? `${(n / 1000).toFixed(1)} s` : `${Math.round(n / 60000)} min`);
