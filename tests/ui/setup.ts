/** Empties the UI test database and fills it with one demo research day. Needs "test" in the database name. */
import pg from "pg";
import { createUser } from "../../lib/auth"; import { closeDb, getDb } from "../../lib/db/client"; import { migrate } from "../../lib/db/migrate"; import { seed } from "../../lib/seed"; import { fixtureProviders } from "../../providers/fixtures"; import { runMany } from "../../workflows/runner";
(async () => {
  const url = new URL(process.env.DATABASE_URL!), name = url.pathname.slice(1); if (!/^[a-z_]*test[a-z_]*$/.test(name)) throw new Error("Refusing to empty " + name);
  const admin = new URL(url); admin.pathname = "/scout"; const c = new pg.Client({ connectionString: admin.toString() }); await c.connect(); await c.query(`drop database if exists ${name} with (force)`); await c.query(`create database ${name}`); await c.end();
  await migrate(url.toString(), undefined, () => {}); const db = getDb(); await seed(db); await createUser(db, { email: "ui@test.example", name: "UI test", password: "a-long-test-password", role: "admin" });
  await runMany(["WF03", "WF04", "WF02", "WF05", "WF06", "WF07", "WF08", "WF10"], { db, providers: fixtureProviders() }); await closeDb();
})().catch((e) => { console.error(e); process.exit(1); });
