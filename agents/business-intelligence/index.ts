import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { RADII, TEMPLATES, templateByKey, templateFor } from "@/config/business-templates";
import { askAi, type Ctx } from "@/lib/context";
import { schema as s, type Db } from "@/lib/db/client";
import type { Json } from "@/lib/db/schema";
import { hasArabic, slugify } from "@/lib/text";
import { DEFAULT_FINANCE } from "@/services/finance";
import { COMPONENTS, type Weights } from "@/services/scoring";
import { PROMPTS } from "@/prompts/agents";

const strs = (max: number) => z.array(z.string().trim().min(1).max(200)).max(max);
const weights = z.object(Object.fromEntries(COMPONENTS.map((c) => [c, z.number().int().min(0).max(100)])) as Record<(typeof COMPONENTS)[number], z.ZodNumber>).refine((w) => Object.values(w).reduce((a, b) => a + b, 0) === 100, "Weights must add up to 100");
export const projectInput = z.object({
  name: z.string().trim().min(2).max(120), nameAr: z.string().trim().max(120).nullish(), description: z.string().trim().max(4000).default(""), activities: strs(40).default([]), targetCustomers: strs(30).optional(), country: z.literal("OM").default("OM"), governorateCodes: z.array(z.string().length(2)).max(11).default([]),
  rentBudgetOmr: z.number().positive().max(100000), negotiationCeilingOmr: z.number().positive().max(100000), targetAreaSqm: z.number().positive().max(10000), minAreaSqm: z.number().positive().max(10000), maxAreaSqm: z.number().positive().max(10000),
  propertyTypes: strs(12).optional(), requiredInfrastructure: strs(12).optional(), weights: weights.optional(), searchFrequency: z.enum(["daily", "weekly", "manual"]).default("daily"), researchBudgetUsdMonthly: z.number().min(0).max(1000).default(5), template: z.string().optional(), competitorTerms: strs(8).optional(),
});
const consistent = (v: { rentBudgetOmr: number; negotiationCeilingOmr: number; minAreaSqm: number; targetAreaSqm: number; maxAreaSqm: number }) => v.negotiationCeilingOmr >= v.rentBudgetOmr && v.minAreaSqm <= v.targetAreaSqm && v.targetAreaSqm <= v.maxAreaSqm;
export const createProjectSchema = projectInput.refine(consistent, "The negotiation ceiling must be at least the budget, and the target size must sit between the minimum and maximum");
export type ProjectInput = z.infer<typeof projectInput>;

export const aiAnalysis = z.object({ customerSegments: z.array(z.string()), demandCategories: z.array(z.string()), relevantCategories: z.array(z.string()), competitorTerms: z.array(z.string()), infrastructure: z.array(z.string()), risks: z.array(z.string()), keywordsArabic: z.array(z.string()), keywordsEnglish: z.array(z.string()) });
const CATS = [...new Set(TEMPLATES.flatMap((t) => [...t.criteria.demandCategories, ...t.criteria.relevantCategories]))];
/** Rule-based first. AI may add detail when it is configured, and its answer is limited to categories we can measure. */
export async function analyzeIdea(ctx: Ctx | null, i: Pick<ProjectInput, "name" | "description" | "activities"> & { template?: string }) {
  const text = [i.name, i.description, ...i.activities].join(" "); const t = i.template ? templateByKey(i.template) : templateFor(text); const { labelEn, labelAr } = t; const base = { template: t.key, labelEn, labelAr, customers: t.customers, propertyTypes: t.propertyTypes, infrastructure: t.infrastructure, criteria: { ...t.criteria, template: t.key, radiiMeters: RADII }, weights: t.weights as Weights, keywordsAr: t.keywordsAr, keywordsEn: t.keywordsEn, risks: t.risks, usedAi: false, aiNote: null as string | null };
  if (!ctx?.ai || !ctx.settings.ai.analyzeProjects) return { ...base, aiNote: ctx?.aiReason ?? null };
  try { const a = await askAi(ctx, { tier: "smart", system: PROMPTS["business-intelligence"], prompt: JSON.stringify({ business: { name: i.name, description: i.description, activities: i.activities }, allowedCategories: CATS, startingPoint: { customers: t.customers, demand: t.criteria.demandCategories, relevant: t.criteria.relevantCategories } }), schema: aiAnalysis, maxTokens: 6000 }, "analyze_business"); const demand = a.demandCategories.filter((c) => CATS.includes(c)), relevant = a.relevantCategories.filter((c) => CATS.includes(c) && !demand.includes(c));
    return { ...base, usedAi: true, customers: a.customerSegments.slice(0, 10).map((x) => x.slice(0, 200)), risks: a.risks.slice(0, 8), keywordsAr: [...t.keywordsAr, ...a.keywordsArabic.filter(hasArabic).slice(0, 5)], keywordsEn: [...t.keywordsEn, ...a.keywordsEnglish.slice(0, 5)], criteria: { ...base.criteria, demandCategories: demand.length ? demand : base.criteria.demandCategories, relevantCategories: relevant.length ? relevant : base.criteria.relevantCategories, competitorTerms: a.competitorTerms.length ? a.competitorTerms.slice(0, 4) : base.criteria.competitorTerms } };
  } catch (e) { return { ...base, aiNote: `AI analysis was skipped: ${(e as Error).message}` }; }
}
export type IdeaAnalysis = Awaited<ReturnType<typeof analyzeIdea>>;
/** New projects start as drafts. Research begins only after the user approves the assumptions. */
export async function createProject(db: Db, ctx: Ctx | null, input: ProjectInput, o: { userId?: string; approve?: boolean } = {}) {
  const v = createProjectSchema.parse(input); const a = await analyzeIdea(ctx, v); const slug = `${slugify(v.name).replace(/[^a-z0-9-]/g, "") || "project"}-${Math.random().toString(36).slice(2, 7)}`; const criteria = { ...a.criteria, ...(v.competitorTerms ? { competitorTerms: v.competitorTerms } : {}) };
  const assumptions: Json[] = [{ key: "template", value: a.labelEn, why: "Chosen from your business name and activities" }, { key: "customers", value: a.customers }, { key: "demand_places", value: criteria.demandCategories, why: "Places that suggest customers, counted within 5 km" }, { key: "relevant_places", value: criteria.relevantCategories, why: "Businesses that help this one, counted within 3 km" }, { key: "weights", value: v.weights ?? a.weights }, { key: "risks", value: a.risks }, { key: "ai", value: a.usedAi ? "Refined with AI" : (a.aiNote ?? "Rule-based") }];
  return db.transaction(async (tx) => { const [p] = await tx.insert(s.businessProjects).values({ slug, name: v.name, nameAr: v.nameAr, description: v.description, activities: v.activities, targetCustomers: v.targetCustomers ?? a.customers, governorateCodes: v.governorateCodes, status: o.approve ? "active" : "draft", createdBy: o.userId }).returning();
    await tx.insert(s.projectSettings).values({ projectId: p.id, rentBudgetOmr: v.rentBudgetOmr, negotiationCeilingOmr: v.negotiationCeilingOmr, targetAreaSqm: v.targetAreaSqm, minAreaSqm: v.minAreaSqm, maxAreaSqm: v.maxAreaSqm, propertyTypes: v.propertyTypes ?? a.propertyTypes, requiredInfrastructure: v.requiredInfrastructure ?? a.infrastructure, locationCriteria: criteria, financeAssumptions: DEFAULT_FINANCE, searchFrequency: v.searchFrequency, researchBudgetUsdMonthly: v.researchBudgetUsdMonthly, aiAssumptions: assumptions, assumptionsApprovedAt: o.approve ? new Date() : null });
    await tx.insert(s.projectScoringWeights).values(Object.entries(v.weights ?? a.weights).map(([component, weight]) => ({ projectId: p.id, component, weight }))); const kws = [...a.keywordsAr, ...a.keywordsEn]; if (kws.length) await tx.insert(s.searchKeywords).values(kws.map((keyword) => ({ keyword, language: hasArabic(keyword) ? "ar" : "en", projectId: p.id, origin: a.usedAi ? "ai" : "template" }))).onConflictDoNothing(); return p; });
}
export async function approveAssumptions(db: Db, projectId: string) {
  await db.update(s.projectSettings).set({ assumptionsApprovedAt: new Date() }).where(eq(s.projectSettings.projectId, projectId)); await db.update(s.businessProjects).set({ status: "active" }).where(and(eq(s.businessProjects.id, projectId), isNull(s.businessProjects.deletedAt)));
  await rescoreAll(db); // reuse properties we already know: measure them against the new project's criteria
}
export const rescoreAll = (db: Db) => db.update(s.properties).set({ needsLocation: true, needsScoring: true }).where(sql`${s.properties.deletedAt} is null`);
