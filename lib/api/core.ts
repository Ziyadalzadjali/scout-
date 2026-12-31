import { z } from "zod";
import type { AuthUser, Role } from "../auth";
import { atLeast, SESSION_COOKIE, userByToken, validServiceToken } from "../auth";
import { getDb, schema as s, type Db } from "../db/client";
import { env } from "../env";

export class ApiError extends Error { constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); } }
export const notFound = (what = "Item") => new ApiError(404, "not_found", `${what} was not found`);
export type Req<B = any, Q = any> = { db: Db; user: AuthUser; params: Record<string, string>; body: B; query: Q; ip: string; request: Request; audit: (action: string, entity?: string, entityId?: string, detail?: Record<string, unknown>) => Promise<void> };
export type Route = { method: "GET" | "POST" | "PATCH" | "DELETE"; path: string; auth: Role | "public" | "service"; summary: string; tag: string; body?: z.ZodType; query?: z.ZodType; limit?: [count: number, seconds: number]; handler: (r: Req) => Promise<unknown> };
type Meta = { total: number; page: number; pageSize: number };
export class Paged { constructor(public data: unknown[], public meta: Meta) {} }
export const pageQuery = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1), pageSize: z.coerce.number().int().min(1).max(200).default(50) });

const buckets = new Map<string, { n: number; reset: number }>();
export function rateLimit(key: string, [count, seconds]: [number, number], now = Date.now()): number | null { const b = buckets.get(key); if (buckets.size > 20_000) for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k); if (!b || b.reset < now) { buckets.set(key, { n: 1, reset: now + seconds * 1000 }); return null; } return ++b.n > count ? Math.ceil((b.reset - now) / 1000) : null; }
/** Forwarding headers are only believed when the app is told it runs behind our own Nginx. */
export const clientIp = (r: Request) => (env().TRUST_PROXY ? (r.headers.get("x-real-ip") ?? "proxy") : "direct");
const cookie = (r: Request, name: string) => r.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(name + "="))?.slice(name.length + 1);
export const tokenOf = (r: Request) => cookie(r, SESSION_COOKIE);
const fail = (status: number, code: string, message: string, details?: unknown, headers: Record<string, string> = {}) => Response.json({ error: { code, message, ...(details ? { details } : {}) } }, { status, headers: { "cache-control": "no-store", ...headers } });
/** Browser writes must come from our own pages. */
export function sameOrigin(r: Request): boolean { const o = r.headers.get("origin"); if (!o) return r.headers.get("sec-fetch-site") === "same-origin" || r.headers.get("x-requested-with") === "scout"; try { const h = new URL(o).host; return h === r.headers.get("host") || h === new URL(env().APP_URL).host; } catch { return false; } }

export function makeHandler(routes: Route[], getDatabase: () => Db = getDb) {
  const compiled = routes.map((r) => ({ r, parts: r.path.split("/") }));
  return async (request: Request, path: string): Promise<Response> => {
    const seg = path.split("/"); let params: Record<string, string> = {}; const matches = compiled.filter(({ parts }) => parts.length === seg.length && parts.every((p, i) => p.startsWith(":") || p === seg[i])).sort((a, b) => a.parts.filter((p) => p.startsWith(":")).length - b.parts.filter((p) => p.startsWith(":")).length); const hit = matches.find((m) => m.r.method === request.method); if (!hit) return matches.length ? fail(405, "method_not_allowed", "This method is not supported here") : fail(404, "not_found", "No such endpoint");
    const { r, parts } = hit; params = Object.fromEntries(parts.flatMap((p, i) => (p.startsWith(":") ? [[p.slice(1), decodeURIComponent(seg[i])]] : []))); const ip = clientIp(request);
    try { const db = getDatabase(); let user: AuthUser = { id: "", email: "", name: "", role: "viewer" };
      if (r.auth === "service") { if (!validServiceToken(request.headers.get("authorization"), env().INTERNAL_API_TOKEN)) return fail(401, "unauthorized", "A valid service token is required"); }
      else if (r.auth !== "public") { const u = await userByToken(db, tokenOf(request)); if (!u) return fail(401, "unauthorized", "Please sign in"); if (!atLeast(u, r.auth)) return fail(403, "forbidden", `This needs the ${r.auth} role`); user = u; }
      if (r.auth !== "service" && request.method !== "GET" && !sameOrigin(request)) return fail(403, "bad_origin", "This request did not come from the dashboard");
      const wait = rateLimit(`${r.method} ${r.path}|${user.id || ip}`, r.limit ?? (r.method === "GET" ? [300, 60] : [60, 60])); if (wait) return fail(429, "rate_limited", "Too many requests. Please wait a moment.", undefined, { "retry-after": String(wait) });
      for (const [k, v] of Object.entries(params)) if (/id$/i.test(k) && !z.string().uuid().safeParse(v).success) return fail(400, "invalid_request", `${k} is not valid`);
      let body: unknown; if (r.body) { if (Number(request.headers.get("content-length") ?? 0) > 2_000_000) return fail(413, "too_large", "The request is too large"); const text = await request.text(); if (text.length > 2_000_000) return fail(413, "too_large", "The request is too large"); let json: unknown; try { json = text ? JSON.parse(text) : {}; } catch { return fail(400, "invalid_json", "The request is not valid JSON"); } const p = r.body.safeParse(json); if (!p.success) return fail(400, "invalid_request", p.error.issues[0]?.message ?? "Invalid request", p.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }))); body = p.data; }
      let query: unknown = {}; if (r.query) { const p = r.query.safeParse(Object.fromEntries(new URL(request.url).searchParams)); if (!p.success) return fail(400, "invalid_request", p.error.issues[0]?.message ?? "Invalid query"); query = p.data; }
      const out = await r.handler({ db, user, params, body, query, ip, request, audit: async (action, entity, entityId, detail) => { await db.insert(s.auditLogs).values({ userId: user.id || null, actor: user.email || r.auth, action, entity, entityId, detail, ip }); } });
      if (out instanceof Response) return out; if (out instanceof Paged) return Response.json({ data: out.data, meta: out.meta }, { headers: { "cache-control": "no-store" } }); return Response.json({ data: out ?? null }, { headers: { "cache-control": "no-store" } });
    } catch (e) { if (e instanceof ApiError) return fail(e.status, e.code, e.message, e.details); if (e instanceof z.ZodError) return fail(400, "invalid_request", e.issues[0]?.message ?? "Invalid request"); const ref = crypto.randomUUID().slice(0, 8); console.error(`[api ${ref}] ${request.method} ${path}`, e); return fail(500, "internal_error", `Something went wrong. Reference: ${ref}`); }
  };
}
