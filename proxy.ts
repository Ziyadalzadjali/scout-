import { NextResponse, type NextRequest } from "next/server";
/** A fresh nonce per page: no inline or third-party script can run, even if advert text slipped through. */
export function proxy(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID()); const dev = process.env.NODE_ENV !== "production"; let tiles = ""; try { tiles = new URL((process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org").replace(/[{}]/g, "")).origin; } catch { /* default below */ }
  const csp = `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: ${tiles}; connect-src 'self' ${tiles}${dev ? " ws:" : ""}; font-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`;
  const headers = new Headers(req.headers); headers.set("x-nonce", nonce); headers.set("content-security-policy", csp); const res = NextResponse.next({ request: { headers } }); res.headers.set("content-security-policy", csp); return res;
}
export const config = { matcher: [{ source: "/((?!api|_next/static|_next/image|favicon.ico|icon.svg|maplibre).*)" }] };
