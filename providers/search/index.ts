import { env } from "@/lib/env";
import { cleanText } from "@/lib/text";
export type SearchResult = { title: string; url: string; description: string; age?: string | null };
export interface SearchProvider { name: string; costPerRequest: number; search(query: string, o: { count: number }): Promise<SearchResult[]> }
export class ProviderError extends Error { constructor(m: string, public status?: number, public retryAfterMs?: number) { super(m); this.name = "ProviderError"; } }

async function json(url: string, init: RequestInit, name: string) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new ProviderError(`${name} answered ${r.status}`, r.status, Number(r.headers.get("retry-after")) * 1000 || undefined);
  return r.json() as Promise<any>;
}
const clean = (r: SearchResult[]) => r.filter((x) => /^https?:\/\//.test(x.url ?? "")).map((x) => ({ ...x, title: cleanText(x.title, 300), description: cleanText(x.description, 2000) }));

/** https://api-dashboard.search.brave.com — $5 per 1,000 requests with $5 free credit a month (checked 31 Dec 2026). */
export class BraveSearch implements SearchProvider {
  name = "brave"; costPerRequest = 0.005; constructor(private key: string) {}
  async search(q: string, o: { count: number }) {
    const u = new URL("https://api.search.brave.com/res/v1/web/search"); u.search = new URLSearchParams({ q, count: String(Math.min(20, o.count)), country: "ALL", extra_snippets: "true" }).toString();
    const d = await json(u.toString(), { headers: { accept: "application/json", "x-subscription-token": this.key } }, "Brave Search");
    return clean((d.web?.results ?? []).map((r: any) => ({ title: r.title ?? "", url: r.url, description: [r.description, ...(r.extra_snippets ?? [])].filter(Boolean).join(" . "), age: r.page_age ?? null })));
  }
}
export class TavilySearch implements SearchProvider {
  name = "tavily"; costPerRequest = 0.008; constructor(private key: string) {}
  async search(query: string, o: { count: number }) {
    const d = await json("https://api.tavily.com/search", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${this.key}` }, body: JSON.stringify({ query, max_results: Math.min(20, o.count), search_depth: "basic" }) }, "Tavily");
    return clean((d.results ?? []).map((r: any) => ({ title: r.title ?? "", url: r.url, description: r.content ?? "", age: r.published_date ?? null })));
  }
}
export function searchProvider(): SearchProvider | null {
  const e = env(); if (e.SEARCH_PROVIDER === "none") return null;
  if (e.SEARCH_PROVIDER !== "tavily" && e.BRAVE_SEARCH_API_KEY) return new BraveSearch(e.BRAVE_SEARCH_API_KEY);
  return e.SEARCH_PROVIDER !== "brave" && e.TAVILY_API_KEY ? new TavilySearch(e.TAVILY_API_KEY) : null;
}
