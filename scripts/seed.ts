import { closeDb, getDb } from "../lib/db/client"; import { env } from "../lib/env"; import { seed } from "../lib/seed";
seed(getDb(), { sources: !env().SCOUT_DEMO_MODE }).then(() => console.log("Starting data is in place.")).catch((e) => { console.error(e); process.exitCode = 1; }).finally(closeDb);
