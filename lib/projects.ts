import { and, eq, isNull } from "drizzle-orm";
import { DEFAULT_WEIGHTS, type ProjectRules, type Weights } from "@/services/scoring";
import { schema as s, type Db } from "./db/client";
export async function loadProject(db: Db, id: string) {
  const [r] = await db.select({ project: s.businessProjects, settings: s.projectSettings }).from(s.businessProjects).innerJoin(s.projectSettings, eq(s.projectSettings.projectId, s.businessProjects.id)).where(and(eq(s.businessProjects.id, id), isNull(s.businessProjects.deletedAt))); if (!r) return null;
  const w = await db.select().from(s.projectScoringWeights).where(eq(s.projectScoringWeights.projectId, id)); const weights = { ...DEFAULT_WEIGHTS, ...Object.fromEntries(w.map((x) => [x.component, x.weight])) } as Weights; const st = r.settings;
  const rules: ProjectRules = { rentBudget: st.rentBudgetOmr, ceiling: st.negotiationCeilingOmr, targetArea: st.targetAreaSqm, minArea: st.minAreaSqm, maxArea: st.maxAreaSqm, propertyTypes: st.propertyTypes, requiredInfrastructure: st.requiredInfrastructure, weights }; return { ...r, weights, rules };
}
export type LoadedProject = NonNullable<Awaited<ReturnType<typeof loadProject>>>;
export const listProjects = (db: Db) => db.select().from(s.businessProjects).where(isNull(s.businessProjects.deletedAt)).orderBy(s.businessProjects.createdAt);
