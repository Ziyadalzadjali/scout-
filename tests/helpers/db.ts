import { sql } from "drizzle-orm";
import { createUser, login, SESSION_COOKIE, type Role } from "@/lib/auth";
import { makeHandler } from "@/lib/api/core";
import { internalRoutes, routes } from "@/lib/api/routes";
import { getDb, type Db } from "@/lib/db/client";
import { migrate } from "@/lib/db/migrate";
import { seed } from "@/lib/seed";

/** Empties and rebuilds the test database. vitest.config.ts refuses any database without "test" in its name. */
export async function freshDb(o: { sources?: boolean; project?: boolean } = {}): Promise<Db> {
  const db = getDb(); const name = (await db.execute(sql`select current_database() n`)).rows[0].n as string; if (!/test/.test(name)) throw new Error("Refusing to empty " + name);
  await migrate(process.env.DATABASE_URL!, undefined, () => {});
  const t = (await db.execute(sql`select string_agg(format('%I', tablename), ',') t from pg_tables where schemaname='public' and tablename not in ('schema_migrations','spatial_ref_sys')`)).rows[0].t as string;
  await db.execute(sql.raw(`truncate ${t} restart identity cascade`)); await seed(db, o); return db;
}
const api = makeHandler(routes), internal = makeHandler(internalRoutes);
export type Reply = { status: number; json: any; headers: Headers };
export async function call(method: string, path: string, o: { cookie?: string; body?: unknown; headers?: Record<string, string>; internal?: boolean } = {}): Promise<Reply> {
  const headers: Record<string, string> = { "x-requested-with": "scout", ...(o.cookie ? { cookie: `${SESSION_COOKIE}=${o.cookie}` } : {}), ...o.headers };
  const res = await (o.internal ? internal : api)(new Request(`http://localhost:3000/api/v1/${path}`, { method, headers, body: o.body === undefined ? undefined : typeof o.body === "string" ? o.body : JSON.stringify(o.body) }), path.split("?")[0]);
  return { status: res.status, json: await res.json(), headers: res.headers };
}
export async function userWith(db: Db, role: Role) { const email = `${role}@test.example`, password = "a-long-test-password"; await createUser(db, { email, name: role, password, role }); return (await login(db, email, password))!.token; }
