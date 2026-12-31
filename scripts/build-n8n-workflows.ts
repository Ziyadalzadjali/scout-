/** npm run n8n:build    writes n8n/workflows/*.json from workflows/definitions.ts, so n8n and the app never disagree. */
import { mkdirSync, writeFileSync } from "node:fs";
import { WORKFLOWS, type WorkflowDef } from "../workflows/definitions";

const CREDENTIAL = { httpHeaderAuth: { id: "scoutServiceToken", name: "Scout service token" } };
const APP = "={{ $('Config').first().json.appUrl }}";
type Node = Record<string, unknown> & { name: string };
let n = 0;
const uid = (key: string) => `00000000-0000-4000-8000-${(key.replace(/\D/g, "") + String(++n).padStart(4, "0")).padStart(12, "0")}`;

const config = (key: string, pos: number[]): Node => ({ id: uid(key), name: "Config", type: "n8n-nodes-base.set", typeVersion: 3.4, position: pos, executeOnce: true, parameters: { assignments: { assignments: [{ id: "a1", name: "appUrl", type: "string", value: "http://scout-app:3000" }, { id: "a2", name: "n8nUrl", type: "string", value: "http://127.0.0.1:5678" }] }, includeOtherFields: false, options: {} }, notes: "Change these two addresses to match your server", notesInFlow: true });
const http = (key: string, name: string, method: string, url: string, pos: number[], o: { body?: string; timeout?: number; tries?: number; keepGoing?: boolean } = {}): Node => ({ id: uid(key), name, type: "n8n-nodes-base.httpRequest", typeVersion: 4.2, position: pos, credentials: CREDENTIAL, retryOnFail: (o.tries ?? 3) > 1, maxTries: o.tries ?? 3, waitBetweenTries: 5000, ...(o.keepGoing ? { onError: "continueRegularOutput" } : {}), parameters: { method, url, authentication: "genericCredentialType", genericAuthType: "httpHeaderAuth", ...(o.body ? { sendBody: true, specifyBody: "json", jsonBody: o.body } : {}), options: { timeout: o.timeout ?? 30000 } } });
const check = (key: string, name: string, expr: string, pos: number[]): Node => ({ id: uid(key), name, type: "n8n-nodes-base.if", typeVersion: 2.2, position: pos, parameters: { conditions: { options: { caseSensitive: true, leftValue: "", typeValidation: "loose", version: 2 }, combinator: "and", conditions: [{ id: "c1", leftValue: `={{ ${expr} }}`, rightValue: "", operator: { type: "boolean", operation: "true", singleValue: true } }] }, looseTypeValidation: true, options: {} } });
const wait = (key: string, name: string, seconds: number, pos: number[]): Node => ({ id: uid(key), name, type: "n8n-nodes-base.wait", typeVersion: 1.1, position: pos, webhookId: uid(key), parameters: { amount: seconds, unit: "seconds" } });
const manual = (key: string, pos: number[]): Node => ({ id: uid(key), name: "Run by hand", type: "n8n-nodes-base.manualTrigger", typeVersion: 1, position: pos, parameters: {} });
const hook = (w: WorkflowDef, pos: number[]): Node => ({ id: uid(w.key), name: "Called by WF01", type: "n8n-nodes-base.webhook", typeVersion: 2, position: pos, webhookId: uid(w.key), credentials: CREDENTIAL, parameters: { httpMethod: "POST", path: `scout-${w.key.toLowerCase()}`, authentication: "headerAuth", responseMode: "onReceived", options: {} } });
const every = (key: string, minutes: number, pos: number[]): Node => ({ id: uid(key), name: `Every ${minutes} minutes`, type: "n8n-nodes-base.scheduleTrigger", typeVersion: 1.2, position: pos, parameters: { rule: { interval: [{ field: "minutes", minutesInterval: minutes }] } } });
const note = (key: string, content: string, pos: number[], h = 260): Node => ({ id: uid(key), name: "Read me", type: "n8n-nodes-base.stickyNote", typeVersion: 1, position: pos, parameters: { content, height: h, width: 420 } });

type Links = Record<string, { main: { node: string; type: "main"; index: 0 }[][] }>;
const link = (l: Links, from: string, to: string, output = 0) => { const m = (l[from] ??= { main: [] }).main; while (m.length <= output) m.push([]); m[output].push({ node: to, type: "main", index: 0 }); };

/** Start the run, then for each step: start it in the background, wait for it, retry when the app says so. */
function stages(w: WorkflowDef, l: Links, entry: string, x: number): Node[] {
  const k = w.key; const N = [
    http(k, "Start run", "POST", `${APP}/api/internal/workflows/${k}/start`, [x, 300]), check(k, "Started?", "$json.data.started", [x + 220, 300]),
    { id: uid(k), name: "List steps", type: "n8n-nodes-base.splitOut", typeVersion: 1, position: [x + 440, 300], parameters: { fieldToSplitOut: "data.steps", options: { destinationFieldName: "step" } } } as Node,
    { id: uid(k), name: "One step at a time", type: "n8n-nodes-base.splitInBatches", typeVersion: 3, position: [x + 660, 300], parameters: { batchSize: 1, options: {} } } as Node,
    http(k, "Start step", "POST", `${APP}/api/internal/runs/{{ $('Start run').first().json.data.runId }}/steps/{{ $('One step at a time').item.json.step }}`, [x + 880, 420]), wait(k, "Short pause", 2, [x + 1100, 420]),
    http(k, "Wait for step", "GET", `${APP}/api/internal/runs/{{ $('Start run').first().json.data.runId }}/steps/{{ $('One step at a time').item.json.step }}`, [x + 1320, 420], { timeout: 40000, tries: 5 }),
    check(k, "Finished?", "$json.data.finished", [x + 1540, 420]), check(k, "Stopped by user?", "$json.data.stop", [x + 1760, 300]), check(k, "Try again?", "$json.data.retry", [x + 1760, 560]), wait(k, "Wait before retry", 30, [x + 1980, 560]),
    http(k, "Finish run", "POST", `${APP}/api/internal/runs/{{ $('Start run').first().json.data.runId }}/finish`, [x + 1980, 120])];
  link(l, entry, "Start run"); link(l, "Start run", "Started?"); link(l, "Started?", "List steps", 0); link(l, "List steps", "One step at a time"); link(l, "One step at a time", "Finish run", 0); link(l, "One step at a time", "Start step", 1); link(l, "Start step", "Short pause"); link(l, "Short pause", "Wait for step"); link(l, "Wait for step", "Finished?");
  link(l, "Finished?", "Stopped by user?", 0); link(l, "Finished?", "Try again?", 1); link(l, "Stopped by user?", "Finish run", 0); link(l, "Stopped by user?", "One step at a time", 1); link(l, "Try again?", "Wait before retry", 0); link(l, "Try again?", "Short pause", 1); link(l, "Wait before retry", "Start step"); return N;
}
const HELP = (w: WorkflowDef) => `## ${w.key} ${w.title}\n${w.description}.\n\n**Before you switch it on**\n1. Create a *Header Auth* credential named **Scout service token**. Name: \`Authorization\`. Value: \`Bearer <INTERNAL_API_TOKEN>\`.\n2. Choose it in every node that asks for it.\n3. Check both addresses in **Config**.\n\nAll decisions, limits and budgets are in the app. This workflow only starts steps and waits.`;

export function build(w: WorkflowDef) {
  n = 0; const l: Links = {}, k = w.key; const nodes: Node[] = [note(k, HELP(w), [-460, -40], 340), config(k, [220, 300])]; let pinData = {};
  if (k === "WF01") {
    nodes.push(every(k, 10, [0, 220]), manual(k, [0, 400]), http(k, "What is due?", "GET", `${APP}/api/internal/due`, [440, 300]), check(k, "Anything due?", "$json.data.due.length > 0", [660, 300]));
    for (const t of ["Every 10 minutes", "Run by hand"]) link(l, t, "Config"); link(l, "Config", "What is due?"); link(l, "What is due?", "Anything due?"); nodes.push(...stages(w, l, "Anything due?", 880));
    nodes.push({ id: uid(k), name: "List workflows", type: "n8n-nodes-base.splitOut", typeVersion: 1, position: [3300, 120], parameters: { fieldToSplitOut: "data.due", options: { destinationFieldName: "key" } } }, { id: uid(k), name: "Due list", type: "n8n-nodes-base.set", typeVersion: 3.4, position: [3080, 120], parameters: { mode: "raw", jsonOutput: "={{ JSON.stringify($('What is due?').first().json) }}", options: {} } }, http(k, "Start each workflow", "POST", "={{ $('Config').first().json.n8nUrl }}/webhook/scout-{{ $json.key.toLowerCase() }}", [3520, 120], { keepGoing: true }));
    link(l, "Finish run", "Due list"); link(l, "Due list", "List workflows"); link(l, "List workflows", "Start each workflow");
  } else {
    nodes.push(manual(k, [0, 400]), hook(w, [0, 220])); link(l, "Run by hand", "Config"); link(l, "Called by WF01", "Config"); nodes.push(...stages(w, l, "Config", 440)); pinData = { "Called by WF01": [{ json: { body: { note: "TEST DATA. Not a real event. n8n uses it only when you press Test workflow." } } }] };
    if (k === "WF12") {
      nodes.push(every(k, 15, [0, 40]), { id: uid(k), name: "When a workflow fails", type: "n8n-nodes-base.errorTrigger", typeVersion: 1, position: [0, 760], parameters: {} }, { ...config(k, [220, 760]), name: "Config for errors" },
        http(k, "Report the failure", "POST", "={{ $('Config for errors').first().json.appUrl }}/api/internal/errors", [440, 760], { body: "={{ JSON.stringify({ workflow: $('When a workflow fails').first().json.workflow.name, message: ($('When a workflow fails').first().json.execution?.error?.message ?? $('When a workflow fails').first().json.trigger?.error?.message ?? 'Unknown error').slice(0, 1900), executionId: String($('When a workflow fails').first().json.execution?.id ?? '') }) }}" }));
      link(l, "Every 15 minutes", "Config"); link(l, "When a workflow fails", "Config for errors"); link(l, "Config for errors", "Report the failure");
    }
  }
  return { id: `Scout${k}000000000`.slice(0, 16), name: `Scout ${k} ${w.title}`, active: false, nodes, connections: l, pinData, settings: { executionOrder: "v1", timezone: "Asia/Muscat", executionTimeout: w.maxMinutes * 60 + 120, saveDataSuccessExecution: "none", saveDataErrorExecution: "all", saveManualExecutions: true, callerPolicy: "workflowsFromSameOwner", ...(k === "WF12" ? {} : { errorWorkflow: "ScoutWF120000000" }) }, tags: [] };
}
if (process.argv[1]?.includes("build-n8n")) { mkdirSync("n8n/workflows", { recursive: true }); for (const w of WORKFLOWS) writeFileSync(`n8n/workflows/${w.file}.json`, JSON.stringify(build(w), null, 2) + "\n"); console.log(`Wrote ${WORKFLOWS.length} workflow files to n8n/workflows`); }
