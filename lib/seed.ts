import { eq, sql } from "drizzle-orm";
import { createProject } from "@/agents/business-intelligence";
import { FIRST_STRATEGY } from "@/agents/property-search";
import { saveStrategy } from "@/agents/self-improvement";
import { AGENTS } from "@/config/agents";
import { KEYWORDS_AR, KEYWORDS_EN } from "@/config/keywords";
import { AREAS, GOVERNORATES } from "@/database/seeds/geography";
import { SOURCES } from "@/database/seeds/sources";
import { schema as s, type Db } from "./db/client";
import { slugify } from "./text";
import { domainOf, sourceKey } from "./url";

export const ROLES = [["admin", "Full control, including users, budgets and settings"], ["analyst", "Research, projects and approvals"], ["viewer", "Read only"]] as const;
export const FIRST_PROJECT = { name: "3D Printing and Design Center", nameAr: "مركز الطباعة ثلاثية الأبعاد والتصميم", description: "3D printing, design and custom manufacturing for individuals, students and small businesses. Goal: the best commercial location at the lowest rent and running cost, anywhere in Oman.", activities: ["3D printing services", "3D printer and equipment rental", "Custom 3D product design", "Manufacturing custom parts", "Selling 3D printed products", "Prototype development", "Engineering model production", "Automotive replacement parts", "Educational models", "Custom accessories"], country: "OM" as const, governorateCodes: GOVERNORATES.map((g) => g.code), rentBudgetOmr: 100, negotiationCeilingOmr: 130, targetAreaSqm: 30, minAreaSqm: 20, maxAreaSqm: 40, searchFrequency: "daily" as const, researchBudgetUsdMonthly: 5, template: "digital_fabrication" };
/** Safe to run again: adds what is missing and never overwrites your changes. */
export async function seed(db: Db, o: { sources?: boolean; project?: boolean } = {}) {
  await db.insert(s.roles).values(ROLES.map(([name, description]) => ({ name, description }))).onConflictDoNothing(); await db.insert(s.agents).values(AGENTS.map(([key, name, responsibility], i) => ({ key, name, responsibility, number: i + 1 }))).onConflictDoNothing();
  await db.insert(s.governorates).values(GOVERNORATES.map((g) => ({ code: g.code, nameEn: g.en, nameAr: g.ar, altNames: g.alt }))).onConflictDoNothing(); const gov = new Map((await db.select().from(s.governorates)).map((g) => [g.code, g.id]));
  for (const g of GOVERNORATES) await db.insert(s.wilayats).values(g.wilayats.map(([en, ar, alt = [], c]) => ({ governorateId: gov.get(g.code)!, slug: slugify(en), nameEn: en, nameAr: ar, altNames: alt, lat: c?.[0], lng: c?.[1], coordSource: c ? "GeoNames (CC BY 4.0)" : null }))).onConflictDoNothing(); const wil = new Map((await db.select().from(s.wilayats)).map((w) => [w.nameEn, w]));
  await db.insert(s.geographicAreas).values(AREAS.map(([kind, w, en, ar, alt = []]) => { const x = wil.get(w); if (!x) throw new Error(`Unknown wilayat ${w}`); return { kind, slug: `${x.slug}-${slugify(en)}`, nameEn: en, nameAr: ar, altNames: alt, governorateId: x.governorateId, wilayatId: x.id }; })).onConflictDoNothing();
  await db.insert(s.searchKeywords).values([...KEYWORDS_AR.map((keyword) => ({ keyword, language: "ar" })), ...KEYWORDS_EN.map((keyword) => ({ keyword, language: "en" }))]).onConflictDoNothing();
  if (o.sources !== false) await db.insert(s.sourceRegistry).values(SOURCES.map((x) => ({ name: x.name, url: x.url, canonicalKey: sourceKey(x.url), domain: domainOf(x.url), category: x.category, status: x.status ?? "pending_validation", collectionMethod: x.method ?? "none", permissionStatus: x.permission ?? "unknown", notes: x.notes, aliases: x.aliases ?? [], languages: x.langs ?? [] }))).onConflictDoNothing();
  if (!(await db.select({ n: sql<number>`count(*)::int` }).from(s.strategyVersions))[0].n) await saveStrategy(db, FIRST_STRATEGY, "Starting strategy: 70% proven, 20% new sources, 10% experiments", "system");
  if (o.project !== false && !(await db.select({ id: s.businessProjects.id }).from(s.businessProjects).where(eq(s.businessProjects.name, FIRST_PROJECT.name))).length) await createProject(db, null, FIRST_PROJECT, { approve: true });
}
