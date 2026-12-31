type Rule = { allow: boolean; path: string };
/** RFC 9309 matching: most specific user-agent group, longest matching rule, allow wins ties. */
export function robotsAllows(robotsTxt: string, agent: string, path: string): boolean {
  const groups: { agents: string[]; rules: Rule[] }[] = []; let cur: { agents: string[]; rules: Rule[] } | null = null; let inRules = false;
  for (const line of robotsTxt.slice(0, 500_000).split(/\r?\n/)) {
    const m = line.replace(/#.*/, "").match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i); if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2];
    if (k === "user-agent") { if (!cur || inRules) { cur = { agents: [], rules: [] }; groups.push(cur); inRules = false; } cur.agents.push(v.toLowerCase()); }
    else if ((k === "allow" || k === "disallow") && cur) { inRules = true; if (v) cur.rules.push({ allow: k === "allow", path: v }); }
  }
  const name = agent.toLowerCase().split("/")[0];
  const mine = groups.filter((g) => g.agents.some((a) => a !== "*" && name.startsWith(a)));
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
  let best: Rule | null = null;
  for (const r of rules) if (matches(r.path, path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
  return best ? best.allow : true;
}
function matches(pattern: string, path: string): boolean {
  const end = pattern.endsWith("$"); const parts = (end ? pattern.slice(0, -1) : pattern).split("*"); let pos = 0;
  for (let i = 0; i < parts.length; i++) {
    if (i === 0) { if (!path.startsWith(parts[0])) return false; pos = parts[0].length; continue; }
    if (i === parts.length - 1 && end) return path.length - parts[i].length >= pos && path.endsWith(parts[i]);
    const at = path.indexOf(parts[i], pos); if (at < 0) return false; pos = at + parts[i].length;
  }
  return !end || pos === path.length;
}
/** Looks for wording that forbids automated collection. A hit always means "do not collect". */
export function termsProhibitCollection(text: string): string | null {
  const t = text.replace(/\s+/g, " ");
  const m = t.match(/[^.]{0,120}\b(scrap(e|ing)|spider|crawl(er|ing)?|data[- ]?min(e|ing)|robots?|automated (means|access|device|system|quer)|harvest(ing)?)\b[^.]{0,160}/i);
  if (m && /\b(not|prohibit|forbid|without|unauthori[sz]ed|refrain|may only)\b/i.test(t.slice(Math.max(0, (m.index ?? 0) - 400), (m.index ?? 0) + m[0].length + 200))) return m[0].trim().slice(0, 280);
  const a = t.match(/[^.]{0,100}(يحظر|يمنع|لا يجوز|عدم)[^.]{0,120}(آلي|زحف|كشط|روبوت|استخراج البيانات)[^.]{0,80}/);
  return a ? a[0].trim().slice(0, 280) : null;
}
