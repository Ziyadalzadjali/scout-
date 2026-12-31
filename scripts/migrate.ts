import { env } from "../lib/env";
import { migrate } from "../lib/db/migrate";
migrate(env().DATABASE_URL).then(() => console.log("Database is up to date.")).catch((e) => { console.error(e.message); process.exit(1); });
