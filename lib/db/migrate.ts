import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

/** Applies database/migrations/*.sql in order, each in a transaction. Refuses to run if an applied file was edited. */
export async function migrate(url: string, dir = path.resolve("database/migrations"), log: (m: string) => void = console.log) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("select pg_advisory_lock(727401)");
    await client.query("create table if not exists schema_migrations (name text primary key, checksum text not null, applied_at timestamptz not null default now())");
    const applied = new Map((await client.query("select name, checksum from schema_migrations")).rows.map((r) => [r.name, r.checksum]));
    for (const name of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
      const body = await readFile(path.join(dir, name), "utf8");
      const checksum = createHash("sha256").update(body.replace(/\r\n/g, "\n")).digest("hex");
      if (applied.has(name)) {
        if (applied.get(name) !== checksum) throw new Error(`Migration ${name} was changed after it was applied. Add a new migration instead.`);
        continue;
      }
      await client.query("begin");
      try {
        await client.query(body);
        await client.query("insert into schema_migrations(name, checksum) values ($1,$2)", [name, checksum]);
        await client.query("commit"); log(`applied ${name}`);
      } catch (e) { await client.query("rollback"); throw new Error(`${name}: ${(e as Error).message}`); }
    }
  } finally { await client.end(); }
}
