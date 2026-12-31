import { createHash } from "node:crypto";

const TRACKING = /^(utm_|fbclid|gclid|igsh|igshid|ref$|ref_|source$|mc_|_ga|si$|share|spm)/i;
/** Platforms that were renamed, so the old and new names do not become two sources. Add only confirmed renames. */
const DOMAIN_ALIASES: Record<string, string> = { "olx.com.om": "dubizzle.com.om", "facebook.com.om": "facebook.com", "fb.com": "facebook.com", "m.facebook.com": "facebook.com", "telegram.me": "t.me" };
/** On these hosts the account or group path is the source, not the whole host. */
const PATH_SCOPED = new Set(["facebook.com", "instagram.com", "t.me", "x.com", "linkedin.com", "youtube.com", "tiktok.com"]);

export function domainOf(url: string): string {
  const h = new URL(url).hostname.toLowerCase().replace(/\.$/, "").replace(/^(www|m|mobile|amp)\./, "");
  return DOMAIN_ALIASES[h] ?? h;
}
export function canonicalUrl(url: string): string {
  const u = new URL(url.trim());
  if (!/^https?:$/.test(u.protocol)) throw new Error("Only http and https URLs are supported");
  const params = [...u.searchParams.entries()].filter(([k]) => !TRACKING.test(k)).sort(([a, x], [b, y]) => a.localeCompare(b) || x.localeCompare(y));
  const qs = new URLSearchParams(params).toString();
  let path = u.pathname.replace(/\/{2,}/g, "/").replace(/\/(index\.(html?|php))$/i, "/");
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return `https://${domainOf(url)}${u.port && !["80", "443"].includes(u.port) ? `:${u.port}` : ""}${path === "/" ? "" : path}${qs ? `?${qs}` : ""}`;
}
/** The identity of a source: its domain, or domain plus account path for social platforms. */
export function sourceKey(url: string): string {
  const d = domainOf(url);
  if (!PATH_SCOPED.has(d)) return d;
  const seg = new URL(url).pathname.split("/").filter(Boolean).map((s) => s.toLowerCase());
  if (d === "facebook.com" && seg[0] === "groups") return `${d}/groups/${seg[1] ?? ""}`;
  if (d === "t.me" && seg[0] === "s") return `${d}/${seg[1] ?? ""}`;
  return seg[0] ? `${d}/${seg[0]}` : d;
}
export const isSocial = (url: string) => PATH_SCOPED.has(domainOf(url));
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export function listingIdFromUrl(url: string): string | null {
  const m = new URL(url).pathname.match(/(?:^|[\/\-_]|ID)(\d{5,})(?=$|[\/\-_.])/i);
  return m ? m[1] : null;
}
export function safeHref(url: string | null | undefined): string | null {
  try { return url && /^https?:$/.test(new URL(url).protocol) ? url : null; } catch { return null; }
}
