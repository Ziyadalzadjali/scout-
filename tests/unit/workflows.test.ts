import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dueWorkflows, type RunState } from "@/agents/orchestrator";
import { DEFAULTS } from "@/config/settings";
import { AR } from "@/lib/i18n-ar";
import { build } from "@/scripts/build-n8n-workflows";
import { WORKFLOWS } from "@/workflows/definitions";
import { uiStrings } from "../strings";

const at = (t: string) => new Date(`2026-06-10T${t}:00+04:00`); const S = DEFAULTS.schedule; const done = (k: string, status = "done"): RunState => ({ workflow: k, status, trigger: "n8n" });
describe("daily schedule, Muscat time", () => {
  it("starts nothing early and nothing while paused", () => { expect(dueWorkflows(at("04:59"), S, [])).toEqual([]); expect(dueWorkflows(at("23:59"), { ...S, paused: true }, [])).toEqual([]); });
  it("starts discovery first and waits for each stage", () => { const first = dueWorkflows(at("05:00"), S, []); expect(first.length).toBeGreaterThan(0); expect(dueWorkflows(at("05:01"), S, first.map((k) => done(k, "running")))).toEqual([]); const later = dueWorkflows(at("09:30"), S, first.map((k) => done(k))); expect(later.length).toBeGreaterThan(0); for (const k of later) for (const a of WORKFLOWS.find((w) => w.key === k)!.after) expect(first).toContain(a); });
  it("carries on after a stage failed, and never repeats a stage in one day", () => { const runs: RunState[] = []; for (let i = 0; i < 20; i++) { const d = dueWorkflows(at("23:59"), S, runs); if (!d.length) break; for (const k of d) { expect(runs.some((r) => r.workflow === k)).toBe(false); runs.push(done(k, "failed")); } } expect(runs.length).toBeGreaterThan(8); });
});
describe("n8n files", () => {
  it("has 14 files that match the definitions", () => { expect(WORKFLOWS).toHaveLength(14); for (const w of WORKFLOWS) expect(JSON.parse(readFileSync(`n8n/workflows/${w.file}.json`, "utf8"))).toEqual(JSON.parse(JSON.stringify(build(w)))); });
  it.each(WORKFLOWS.map((w) => [w.key, w] as const))("%s is complete and holds no secret", (_k, w) => {
    const f = build(w), names = new Set(f.nodes.map((n) => n.name)), text = JSON.stringify(f); expect(names.size).toBe(f.nodes.length); expect(new Set(f.nodes.map((n) => n.id)).size).toBe(f.nodes.length); for (const [from, l] of Object.entries(f.connections)) { expect(names).toContain(from); for (const o of l.main) for (const x of o) expect(names).toContain(x.node); } for (const m of text.matchAll(/\$\('([^']+)'\)/g)) expect(names).toContain(m[1]);
    expect(f.active).toBe(false); expect(f.settings.timezone).toBe("Asia/Muscat"); expect(text).not.toMatch(/sk-ant|Bearer [a-z0-9]{12}|eyJ|\$env/i); for (const n of f.nodes as any[]) if (n.type.endsWith("httpRequest")) { expect(n.parameters.options.timeout).toBeGreaterThan(0); expect(n.retryOnFail).toBe(true); expect(n.credentials.httpHeaderAuth.name).toBeTruthy(); }
  });
});
describe("Arabic interface", () => { it("has every sentence", () => { const skip = new Set(["2-digit", "290px", "English", "Feature", "FeatureCollection", "LineString", "Point"]); expect([...uiStrings()].filter((x) => !(x in AR) && !skip.has(x))).toEqual([]); }); });
