import { cleanText } from "./text";
/** Small, linear-time reader for the few things we need from untrusted HTML. No DOM is built, nothing is executed. */
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&#x2F;/gi, "/").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'");
const attr = (tag: string, name: string) => { const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i")); return m ? decode(m[1] ?? m[2] ?? m[3] ?? "") : null; };
export function readHtml(html: string, baseUrl: string) {
  const src = html.slice(0, 2_000_000);
  const jsonLd: unknown[] = [];
  for (const m of src.matchAll(/<script\b([^>]{0,300})>([^<]*(?:<(?!\/script)[^<]*)*)<\/script>/gi)) if (/application\/ld\+json/i.test(m[1])) { try { jsonLd.push(JSON.parse(m[2])); } catch { /* malformed block: skip */ } }
  const noScript = src.replace(/<(script|style|noscript|template)\b[^>]*>[^<]*(?:<(?!\/\1)[^<]*)*<\/\1>/gi, " ").replace(/<!--(?:[^-]|-(?!->))*-->/g, " ");
  const links: { url: string; text: string }[] = [];
  for (const m of noScript.matchAll(/<a\b([^>]{0,2000})>([^<]*(?:<(?!\/a>)[^<]*)*)<\/a>/gi)) {
    const href = attr(" " + m[1], "href"); if (!href || /^(javascript|data|mailto|tel|#)/i.test(href.trim())) continue;
    try { const u = new URL(href, baseUrl); if (/^https?:$/.test(u.protocol)) links.push({ url: u.toString(), text: cleanText(m[2], 1500) }); } catch { /* bad link */ }
    if (links.length >= 2000) break;
  }
  const metas: Record<string, string> = {};
  for (const m of src.matchAll(/<meta\b[^>]{0,3000}>/gi)) { const k = attr(m[0], "property") ?? attr(m[0], "name"); const v = attr(m[0], "content"); if (k && v && !metas[k.toLowerCase()]) metas[k.toLowerCase()] = cleanText(v, 2000); }
  return { title: cleanText(src.match(/<title[^>]*>([^<]*)/i)?.[1], 300), metas, jsonLd, links, text: cleanText(noScript, 60_000), hasPasswordField: /<input\b[^>]*type\s*=\s*["']?password/i.test(src) };
}
