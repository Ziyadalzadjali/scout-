import type { Fetcher } from "@/lib/safe-fetch";
import { env } from "@/lib/env";
import { readHtml } from "@/lib/html";
import { robotsAllows } from "@/lib/robots";
import { cleanText } from "@/lib/text";
import { canonicalUrl, domainOf } from "@/lib/url";
import { classifyResult, type RawListing } from "@/services/extract";

/** Reads adverts from a public page a source permits us to read. Structured data first, then advert links. */
export async function collectPage(fetcher: Fetcher, url: string): Promise<{ listings: RawListing[]; links: { url: string; text: string }[]; status: number; text: string; hasPasswordField: boolean; title: string; description: string }> {
  const r = await fetcher(url); const empty = { listings: [], links: [], status: r.status, text: "", hasPasswordField: false, title: "", description: "" };
  if (r.status !== 200) return empty;
  if (/json/.test(r.contentType)) { try { return { ...empty, listings: fromJson(JSON.parse(r.body)) }; } catch { return empty; } }
  if (/xml|rss|atom/.test(r.contentType) && !/xhtml/.test(r.contentType)) return { ...empty, listings: fromFeed(r.body) };
  const h = readHtml(r.body, r.url); const found = new Map<string, RawListing>(); const add = (l: RawListing | null) => { if (!l) return; try { const k = canonicalUrl(l.url); if (!found.has(k)) found.set(k, l); } catch { /* unusable URL */ } };
  for (const node of h.jsonLd) for (const l of fromJsonLd(node, r.url)) add(l);
  for (const a of h.links) if (domainOf(a.url) === domainOf(url) && a.text.length > 12 && classifyResult(a.url, a.text, "").kind === "listing") add({ url: a.url, title: a.text.slice(0, 300), description: a.text });
  return { listings: [...found.values()].slice(0, 200), links: h.links, status: r.status, text: h.text, hasPasswordField: h.hasPasswordField, title: h.title, description: h.metas.description ?? h.metas["og:description"] ?? "" };
}
type N = Record<string, any>; const first = (v: any) => (Array.isArray(v) ? v[0] : v); const num = (v: any) => { const n = typeof v === "string" ? Number(v.replace(/,/g, "")) : v; return typeof n === "number" && Number.isFinite(n) ? n : null; };
export function fromJsonLd(node: unknown, base: string, depth = 0): RawListing[] {
  if (depth > 6 || !node || typeof node !== "object") return []; if (Array.isArray(node)) return node.slice(0, 300).flatMap((n) => fromJsonLd(n, base, depth + 1));
  const n = node as N; const types = [n["@type"]].flat().map(String); const nested = [n["@graph"], n.itemListElement, n.item, n.mainEntity].filter(Boolean).flatMap((x) => fromJsonLd(x, base, depth + 1));
  if (!types.some((t) => /RealEstateListing|Offer$|Product|Accommodation|Place|Store|LocalBusiness/i.test(t)) || !(n.name || n.headline)) return nested;
  const offer = first(n.offers) ?? (types.includes("Offer") ? n : null); if (!offer && !types.some((t) => /RealEstateListing/i.test(t))) return nested; const spec = first(offer?.priceSpecification) ?? {}; const about = first(n.about) ?? n.itemOffered ?? {}; const geo = n.geo ?? about.geo ?? {}; const addr = n.address ?? about.address ?? {}; const size = n.floorSize ?? about.floorSize ?? {};
  let url: string; try { url = new URL(n.url ?? offer?.url ?? "", base).toString(); } catch { return nested; } if (canonicalUrl(url) === canonicalUrl(base) && nested.length) return nested;
  const code = String(spec.unitCode ?? spec.unitText ?? spec.referenceQuantity?.unitCode ?? ""); const period = /^(MON|month)/i.test(code) ? "monthly" : /^(ANN|year)/i.test(code) ? "yearly" : /^(DAY)/i.test(code) ? "daily" : null; const unit = String(size.unitCode ?? size.unitText ?? "MTK");
  return [{ url, title: cleanText(n.name ?? n.headline, 300), description: cleanText(n.description, 6000), price: num(spec.price ?? offer?.price), currency: spec.priceCurrency ?? offer?.priceCurrency ?? null, period, areaSqm: num(size.value) == null ? null : /FTK|ft/i.test(unit) ? num(size.value)! * 0.09290304 : num(size.value), locationText: typeof addr === "string" ? addr : [addr.streetAddress, addr.addressLocality, addr.addressRegion].filter(Boolean).join(" , "), lat: num(geo.latitude), lng: num(geo.longitude), phone: n.telephone ?? first(offer?.seller)?.telephone ?? null, advertiser: first(offer?.seller)?.name ?? null, publishedAt: n.datePosted ?? n.datePublished ?? null, images: [n.image].flat().map((i: any) => (typeof i === "string" ? i : i?.url)).filter((u: any) => /^https?:/.test(u ?? "")).slice(0, 10) }, ...nested];
}
export function fromJson(d: any): RawListing[] {
  const rows = Array.isArray(d) ? d : (d.listings ?? d.items ?? d.results ?? d.data ?? []); if (!Array.isArray(rows)) return [];
  return rows.slice(0, 500).filter((r: N) => r && typeof r.url === "string" && r.title).map((r: N) => ({ url: r.url, title: String(r.title), description: r.description ?? null, price: num(r.price), currency: r.currency ?? null, period: r.period ?? null, areaSqm: num(r.area_sqm ?? r.area), locationText: r.location ?? null, lat: num(r.lat), lng: num(r.lng), phone: r.phone ?? null, advertiser: r.advertiser ?? null, publishedAt: r.published_at ?? null }));
}
export function fromFeed(xml: string): RawListing[] {
  const tag = (b: string, t: string) => cleanText(b.match(new RegExp(`<${t}\\b[^>]*>([\\s\\S]{0,20000}?)</${t}>`, "i"))?.[1]?.replace(/<!\[CDATA\[|\]\]>/g, ""), 6000);
  return xml.slice(0, 2_000_000).split(/<(?:item|entry)\b/i).slice(1, 301).map((b) => ({ url: tag(b, "link") || (b.match(/<link\b[^>]{0,500}href="([^"]+)"/i)?.[1] ?? ""), title: tag(b, "title"), description: tag(b, "description") || tag(b, "summary") || tag(b, "content"), publishedAt: tag(b, "pubDate") || tag(b, "published") || null })).filter((l) => /^https?:/.test(l.url) && l.title);
}
/** 404 means no rules. Any other failure means we do not know, so we do not collect. */
export async function robotsCheck(fetcher: Fetcher, url: string): Promise<{ allowed: boolean; detail: string }> {
  const u = new URL(url);
  try { const r = await fetcher(`${u.origin}/robots.txt`, { maxBytes: 500_000, accept: "text/plain" }); if ([404, 410].includes(r.status)) return { allowed: true, detail: "No robots.txt" }; if (r.status !== 200) return { allowed: false, detail: `robots.txt answered ${r.status}` };
    const ok = robotsAllows(r.body, env().HTTP_USER_AGENT, u.pathname + u.search); return { allowed: ok, detail: ok ? "robots.txt allows this page" : "robots.txt disallows this page" };
  } catch (e) { return { allowed: false, detail: `robots.txt could not be read: ${(e as Error).message}` }; }
}
