import { eq, sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { schema as s } from "@/lib/db/client";
import { fixtureProviders } from "@/providers/fixtures";
import { runWorkflow } from "@/workflows/runner";
import { call, freshDb, userWith } from "../helpers/db";

/** The twelve steps of the specification, in order. All sources are invented (.example) and nothing touches the network. */
it("goes from a business idea to a daily report", async () => {
  const db = await freshDb({ sources: false, project: false }); const cookie = await userWith(db, "analyst"); const run = (k: string) => runWorkflow(k, "manual", { db, providers: fixtureProviders() });
  // 1. Create a business project
  const made = await call("POST", "projects", { cookie, body: { name: "Test print shop", description: "3D printing and design for students and small businesses", activities: ["3D printing"], rentBudgetOmr: 100, negotiationCeilingOmr: 130, targetAreaSqm: 30, minAreaSqm: 20, maxAreaSqm: 40 } }); expect(made.status, JSON.stringify(made.json)).toBe(200); const id = made.json.data.id; expect((await call("POST", `projects/${id}/approve`, { cookie })).status).toBe(200);
  // 2. Discover a permitted test source
  await run("WF03"); await run("WF04"); const active = await db.select().from(s.sourceRegistry).where(sql`status in ('active','experimental')`); expect(active.length).toBeGreaterThan(0); const known = (await db.select().from(s.sourceRegistry)).length;
  // 3 to 5. Collect, normalize and save properties
  await run("WF02"); const props = await db.select().from(s.properties); expect(props.length).toBeGreaterThan(5); expect(props.some((p) => p.monthlyRentOmr != null && p.areaSqm != null)).toBe(true); for (const p of props) if (!p.paymentPeriod) expect(p.monthlyRentOmr).toBeNull(); const recs = await db.select().from(s.propertySourceRecords); expect(recs.every((r) => /\.example\//.test(r.originalUrl))).toBe(true);
  // 6. Analyze locations
  await run("WF05"); expect((await db.select().from(s.properties)).some((p) => p.lat != null)).toBe(true); expect((await db.select().from(s.pointsOfInterest)).length).toBeGreaterThan(0);
  // 7. Score
  await run("WF06"); await run("WF07"); const scores = await db.select().from(s.propertyScores).where(eq(s.propertyScores.projectId, id)); expect(scores.length).toBeGreaterThan(5); for (const x of scores) if (x.bucket === "shortlist") expect(props.find((p) => p.id === x.propertyId)!.monthlyRentOmr!).toBeLessThanOrEqual(100);
  // 8. Show on the dashboard
  const list = (await call("GET", `properties?project=${id}`, { cookie })).json; expect(list.data[0].score).toBeGreaterThan(0); expect((await call("GET", `dashboard?project=${id}`, { cookie })).status).toBe(200);
  // 9 and 10. Discover and validate one more source
  await run("WF03"); await run("WF04"); const all = await db.select().from(s.sourceRegistry); expect(all.length).toBeGreaterThanOrEqual(known); expect(await db.$count(s.sourceRelationships)).toBeGreaterThan(0); expect(await db.$count(s.sourceValidationResults)).toBeGreaterThan(1);
  // 11 and 12. Learn and report
  await run("WF09"); expect(await db.$count(s.agentLearningHistory)).toBeGreaterThan(0); await run("WF10"); const kinds = new Set((await db.select().from(s.dailyReports)).map((r) => r.kind)); expect(kinds).toEqual(new Set(["properties", "sources", "learning"]));
  expect((await db.select().from(s.workflowRuns)).filter((r) => r.status === "failed" || r.status === "running")).toEqual([]);
});
