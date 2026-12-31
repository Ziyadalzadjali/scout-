/** npm run agent -- WF02        one workflow
 *  npm run agent -- daily       the whole daily sequence */
import { closeDb } from "../lib/db/client"; import { DAILY, WORKFLOWS } from "../workflows/definitions"; import { runMany } from "../workflows/runner";
const a = process.argv.slice(2); const keys = a[0] === "daily" ? DAILY : a.filter((k) => WORKFLOWS.some((w) => w.key === k));
if (!keys.length) { console.log("Choose daily, or:\n" + WORKFLOWS.map((w) => `  ${w.key}  ${w.title}`).join("\n")); process.exit(1); }
runMany(keys).then((r) => { for (const x of r) { console.log(`\n${x.workflow}: ${x.status}${x.error ? ` (${x.error})` : ""}`); console.log(JSON.stringify(x.summary, null, 1).slice(0, 3000)); } if (r.some((x) => x.status === "failed")) process.exitCode = 1; }).finally(closeDb);
