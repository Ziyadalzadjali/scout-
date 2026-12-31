import { readdirSync, readFileSync } from "node:fs";
import { AGENTS } from "@/config/agents";
import { TEMPLATES } from "@/config/business-templates";
import { LABELS } from "@/lib/i18n";
import { FIRST_PROJECT } from "@/lib/seed";
import { WORKFLOWS } from "@/workflows/definitions";
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${d}/${e.name}`] : []));
/** Every string literal in the interface that could be shown to a person: it starts with a capital letter, or it is passed to t(). */
export function uiStrings() {
  const out = new Set<string>();
  for (const f of ["app", "components", "features"].flatMap(files)) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/\b[tT]\("((?:[^"\\]|\\.)*)"/g)) out.add(JSON.parse(`"${m[1]}"`));
    for (const m of src.matchAll(/"([A-Z0-9][^"\\\n=<>{}]*[a-z%)][^"\\\n=<>]*)"/g)) if (!/^(M|Content-|Asia|OpenStreetMap|Add [A-Z_]+ or)/.test(m[1]) && !/className|\[|:\/\//.test(m[1])) out.add(m[1]);
  }
  for (const a of AGENTS) a.forEach((x) => out.add(x));
  for (const w of WORKFLOWS) { out.add(w.title); out.add(w.description); w.steps.forEach((x) => out.add(x.label)); }
  Object.values(LABELS).forEach((x) => out.add(x));
  for (const t of TEMPLATES) [...t.customers, ...t.risks, ...t.infrastructure.map((x) => x.replace(/_/g, " ")), t.labelEn].forEach((x) => out.add(x));
  FIRST_PROJECT.activities?.forEach((x) => out.add(x));
  out.delete(""); return [...out].sort();
}
