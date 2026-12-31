import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { env } from "../env";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
const g = globalThis as unknown as { __scoutPool?: pg.Pool; __scoutDb?: Db };

export function createDb(url: string, max = 5): { db: Db; pool: pg.Pool } {
  const pool = new pg.Pool({ connectionString: url, max, idleTimeoutMillis: 30_000 });
  pool.on("error", (e) => console.error("[db] idle client error", e.message));
  return { db: drizzle(pool, { schema }), pool };
}
export function getDb(): Db {
  if (!g.__scoutDb) {
    const { db, pool } = createDb(env().DATABASE_URL, env().DATABASE_POOL_MAX);
    g.__scoutDb = db; g.__scoutPool = pool;
  }
  return g.__scoutDb;
}
export const closeDb = async () => { await g.__scoutPool?.end(); g.__scoutPool = undefined; g.__scoutDb = undefined; };
export { schema };
