import { describe, expect, it, vi } from "vitest";
import { hashPassword, passwordProblem, validServiceToken, verifyPassword } from "@/lib/auth";
import { rateLimit } from "@/lib/api/core";
import { robotsAllows, termsProhibitCollection } from "@/lib/robots";
import { isPublicAddress, makeSafeFetcher, UnsafeUrlError, vetUrl } from "@/lib/safe-fetch";
import { canonicalUrl, safeHref, sourceKey } from "@/lib/url";

const pub = async () => ["93.184.216.34"];
describe("SSRF protection", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "fc00::1", "fe80::1", "::ffff:169.254.169.254", "64:ff9b::a9fe:a9fe", "2002:7f00:1::"])("%s is not public", (ip) => expect(isPublicAddress(ip)).toBe(false));
  it("allows a public address", () => expect(isPublicAddress("93.184.216.34")).toBe(true));
  it.each(["http://localhost/", "http://127.0.0.1/", "http://2130706433/", "http://0x7f.1/", "http://[::1]/", "http://169.254.169.254/latest/meta-data", "http://metadata.google.internal/", "http://postgres/", "file:///etc/passwd", "ftp://a.example/", "http://user:pw@a.example/", "http://a.example:5432/", "http://localhost./"])("refuses %s", async (u) => { await expect(vetUrl(u, pub)).rejects.toBeInstanceOf(UnsafeUrlError); });
  it("refuses a public name that resolves to a private address", async () => { await expect(vetUrl("https://a.example/", async () => ["93.184.216.34", "10.0.0.5"])).rejects.toBeInstanceOf(UnsafeUrlError); });
  it("checks every redirect again", async () => { const go = vi.fn(async () => ({ status: 302, headers: { location: "http://169.254.169.254/" }, body: "" })); await expect(makeSafeFetcher(pub, go)("https://a.example/")).rejects.toBeInstanceOf(UnsafeUrlError); expect(go).toHaveBeenCalledTimes(1); });
  it("stops redirect loops", async () => { await expect(makeSafeFetcher(pub, async () => ({ status: 302, headers: { location: "https://a.example/again" }, body: "" }))("https://a.example/")).rejects.toThrow("Too many redirects"); });
  it("connects to the address it checked", async () => { const go = vi.fn(async (_u: URL, _a: string) => ({ status: 200, headers: {}, body: "ok" })); await makeSafeFetcher(pub, go)("https://a.example/"); expect(go.mock.calls[0][1]).toBe("93.184.216.34"); });
});
describe("source URL normalization", () => {
  it("ignores tracking, case, www and trailing slashes", () => { expect(canonicalUrl("https://WWW.A.example/shop/1/?utm_source=x&fbclid=y#top")).toBe(canonicalUrl("https://a.example/shop/1")); expect(sourceKey("https://www.a.example/en/shops")).toBe(sourceKey("http://a.example/")); });
  it("keeps social accounts apart", () => expect(sourceKey("https://t.me/one")).not.toBe(sourceKey("https://t.me/two")));
  it("only makes web links clickable", () => { expect(safeHref("javascript:alert(1)")).toBeNull(); expect(safeHref("data:text/html,x")).toBeNull(); expect(safeHref("https://a.example/")).toBeTruthy(); });
});
describe("collection rules", () => {
  it("follows robots.txt", () => { const r = "User-agent: *\nDisallow: /admin\nAllow: /admin/public"; expect(robotsAllows(r, "PropertyScoutBot", "/admin/x")).toBe(false); expect(robotsAllows(r, "PropertyScoutBot", "/admin/public/x")).toBe(true); expect(robotsAllows(r, "PropertyScoutBot", "/shops")).toBe(true); expect(robotsAllows("User-agent: PropertyScoutBot\nDisallow: /", "PropertyScoutBot", "/")).toBe(false); });
  it("finds terms that forbid collection", () => { expect(termsProhibitCollection("You may not use any robot, spider or scraping tool to copy adverts from this website.")).toBeTruthy(); expect(termsProhibitCollection("Adverts are public. Contact us for help.")).toBeNull(); });
});
describe("sign-in building blocks", () => {
  it("hashes passwords with a salt", async () => { const a = await hashPassword("a-long-test-password"), b = await hashPassword("a-long-test-password"); expect(a).not.toBe(b); expect(await verifyPassword("a-long-test-password", a)).toBe(true); expect(await verifyPassword("wrong", a)).toBe(false); expect(passwordProblem("short")).toBeTruthy(); });
  it("compares service tokens exactly", () => { const t = "x".repeat(40); expect(validServiceToken(`Bearer ${t}`, t)).toBe(true); expect(validServiceToken(`Bearer ${t}y`, t)).toBe(false); expect(validServiceToken(null, t)).toBe(false); expect(validServiceToken("Bearer short", "short")).toBe(false); });
  it("limits request rates", () => { const k = "t" + Math.random(); expect(rateLimit(k, [2, 60], 0)).toBeNull(); expect(rateLimit(k, [2, 60], 0)).toBeNull(); expect(rateLimit(k, [2, 60], 0)).toBe(60); expect(rateLimit(k, [2, 60], 61_000)).toBeNull(); });
});
