import http from "node:http";
import https from "node:https";
import { lookup as dnsLookup } from "node:dns/promises";
import ipaddr from "ipaddr.js";
import { env } from "./env";

export class UnsafeUrlError extends Error { constructor(m: string) { super(m); this.name = "UnsafeUrlError"; } }
export type FetchResult = { status: number; url: string; contentType: string; body: string; redirects: string[] };
export type Fetcher = (url: string, opts?: { maxBytes?: number; timeoutMs?: number; accept?: string }) => Promise<FetchResult>;
type Resolver = (host: string) => Promise<string[]>;

/** Only globally routable unicast addresses pass: no loopback, private, link-local, CGNAT, metadata, multicast or reserved ranges. */
export function isPublicAddress(ip: string): boolean {
  try {
    let a = ipaddr.parse(ip);
    if (a.kind() === "ipv6") {
      const six = a as ipaddr.IPv6;
      if (six.isIPv4MappedAddress()) a = six.toIPv4Address(); // e.g. ::ffff:169.254.169.254
      else return six.range() === "unicast";
    }
    return a.range() === "unicast";
  } catch { return false; }
}
const defaultResolver: Resolver = async (h) => (await dnsLookup(h, { all: true, verbatim: true })).map((r) => r.address);

/** Validates a URL and returns the one address the connection must use (so DNS cannot change between check and connect). */
export async function vetUrl(raw: string, resolve: Resolver = defaultResolver): Promise<{ url: URL; address: string }> {
  let url: URL; try { url = new URL(raw); } catch { throw new UnsafeUrlError("Not a valid URL"); }
  if (!/^https?:$/.test(url.protocol)) throw new UnsafeUrlError(`Protocol ${url.protocol} is not allowed`);
  if (url.username || url.password) throw new UnsafeUrlError("URLs with credentials are not allowed");
  if (url.port && !["80", "443"].includes(url.port)) throw new UnsafeUrlError(`Port ${url.port} is not allowed`);
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (ipaddr.isValid(host)) { if (!isPublicAddress(host)) throw new UnsafeUrlError("Private or reserved address"); return { url, address: host }; }
  if (!host.includes(".") || /(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa)$/.test(host)) throw new UnsafeUrlError("Internal hostname");
  const addrs = await resolve(host);
  if (!addrs.length) throw new UnsafeUrlError("Host does not resolve");
  if (addrs.some((a) => !isPublicAddress(a))) throw new UnsafeUrlError("Host resolves to a private or reserved address");
  return { url, address: addrs[0] };
}

function once(url: URL, address: string, o: { maxBytes: number; timeoutMs: number; accept: string }) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>((ok, fail) => {
    const family = ipaddr.parse(address).kind() === "ipv6" ? 6 : 4;
    const req = (url.protocol === "https:" ? https : http).request(url, {
      method: "GET", agent: false, headers: { "user-agent": env().HTTP_USER_AGENT, accept: o.accept, "accept-encoding": "identity", "accept-language": "ar,en;q=0.8" },
      lookup: ((_h: string, opts: { all?: boolean }, cb: (...a: unknown[]) => void) => opts?.all ? cb(null, [{ address, family }]) : cb(null, address, family)) as never,
    }, (res) => {
      const chunks: Buffer[] = []; let n = 0;
      res.on("data", (c: Buffer) => { n += c.length; if (n > o.maxBytes) { req.destroy(new Error(`Response larger than ${o.maxBytes} bytes`)); return; } chunks.push(c); });
      res.on("end", () => { clearTimeout(timer); ok({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }); });
      res.on("error", fail);
    });
    const timer = setTimeout(() => req.destroy(new Error("Request timed out")), o.timeoutMs);
    req.on("error", (e) => { clearTimeout(timer); fail(e); });
    req.end();
  });
}
/** Fetch for untrusted URLs. Every redirect target is vetted again from scratch. */
export function makeSafeFetcher(resolve: Resolver = defaultResolver, transport = once): Fetcher {
  return async (raw, opts = {}) => {
    const o = { maxBytes: opts.maxBytes ?? 2_000_000, timeoutMs: opts.timeoutMs ?? 15_000, accept: opts.accept ?? "text/html,application/xhtml+xml,application/json,application/xml;q=0.9" };
    const redirects: string[] = []; let current = raw;
    for (let hop = 0; hop <= 4; hop++) {
      const { url, address } = await vetUrl(current, resolve);
      const r = await transport(url, address, o);
      if ([301, 302, 303, 307, 308].includes(r.status) && r.headers.location) { current = new URL(r.headers.location, url).toString(); redirects.push(current); continue; }
      return { status: r.status, url: url.toString(), contentType: String(r.headers["content-type"] ?? ""), body: r.body, redirects };
    }
    throw new UnsafeUrlError("Too many redirects");
  };
}
