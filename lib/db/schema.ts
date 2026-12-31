import { sql } from "drizzle-orm";
import {
  boolean, date, doublePrecision, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const ts = (n: string) => timestamp(n, { withTimezone: true, mode: "date" });
const created = () => ts("created_at").notNull().defaultNow();
const updated = () => ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date());
const money = (n: string) => numeric(n, { precision: 12, scale: 3, mode: "number" });
const usd = (n: string) => numeric(n, { precision: 12, scale: 6, mode: "number" });
const strs = (n: string) => text(n).array().notNull().default(sql`'{}'::text[]`);
const json = <T>(n: string) => jsonb(n).$type<T>();
export type Json = Record<string, unknown>;

// ───────────── Identity
export const users = pgTable("users", {
  id: id(), email: text("email").notNull().unique(), name: text("name").notNull(), passwordHash: text("password_hash").notNull(),
  isActive: boolean("is_active").notNull().default(true), failedLogins: integer("failed_logins").notNull().default(0),
  lockedUntil: ts("locked_until"), lastLoginAt: ts("last_login_at"), createdAt: created(), updatedAt: updated(), deletedAt: ts("deleted_at"),
});
export const roles = pgTable("roles", { id: id(), name: text("name").notNull().unique(), description: text("description"), createdAt: created() });
export const userRoles = pgTable("user_roles", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }), createdAt: created(),
}, (t) => [primaryKey({ columns: [t.userId, t.roleId] })]);
export const sessions = pgTable("sessions", {
  id: id(), userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), tokenHash: text("token_hash").notNull().unique(),
  expiresAt: ts("expires_at").notNull(), createdAt: created(),
}, (t) => [index().on(t.userId)]);

// ───────────── Business projects
export const businessProjects = pgTable("business_projects", {
  id: id(), slug: text("slug").notNull().unique(), name: text("name").notNull(), nameAr: text("name_ar"), description: text("description").notNull().default(""),
  activities: strs("activities"), targetCustomers: strs("target_customers"), country: text("country").notNull().default("OM"),
  governorateCodes: strs("governorate_codes"), status: text("status").notNull().default("draft"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }), createdAt: created(), updatedAt: updated(), deletedAt: ts("deleted_at"),
});
export type LocationCriteria = { template: string; demandCategories: string[]; relevantCategories: string[]; competitorTerms: string[]; competitorTags: string[]; complementaryCategories: string[]; radiiMeters: number[] };
export type FinanceAssumptions = {
  depositMonths: number; commissionMonths: number; electricityMonthly: number; internetMonthly: number; waterMonthly: number; coolingMonthly: number; ventilationSetup: number;
  shopPreparation: number; maintenanceMonthly: number; licensingAnnual: number; deliveryMonthly: number; otherFixedMonthly: number; grossMarginPct: number; workingDaysPerMonth: number;
  revenueBest: number | null; revenueBase: number | null; revenueWorst: number | null;
};
export const projectSettings = pgTable("project_settings", {
  id: id(), projectId: uuid("project_id").notNull().unique().references(() => businessProjects.id, { onDelete: "cascade" }),
  rentBudgetOmr: money("rent_budget_omr").notNull(), negotiationCeilingOmr: money("negotiation_ceiling_omr").notNull(),
  targetAreaSqm: money("target_area_sqm").notNull(), minAreaSqm: money("min_area_sqm").notNull(), maxAreaSqm: money("max_area_sqm").notNull(),
  propertyTypes: strs("property_types"), requiredInfrastructure: strs("required_infrastructure"),
  locationCriteria: json<LocationCriteria>("location_criteria").notNull(), financeAssumptions: json<FinanceAssumptions>("finance_assumptions").notNull(),
  searchFrequency: text("search_frequency").notNull().default("daily"), researchBudgetUsdMonthly: usd("research_budget_usd_monthly").notNull().default(5),
  aiAssumptions: json<Json[]>("ai_assumptions").notNull().default([]), assumptionsApprovedAt: ts("assumptions_approved_at"), createdAt: created(), updatedAt: updated(),
});
export const projectScoringWeights = pgTable("project_scoring_weights", {
  id: id(), projectId: uuid("project_id").notNull().references(() => businessProjects.id, { onDelete: "cascade" }), component: text("component").notNull(),
  weight: integer("weight").notNull(), createdAt: created(), updatedAt: updated(),
}, (t) => [unique().on(t.projectId, t.component)]);

// ───────────── Geography
export const governorates = pgTable("governorates", {
  id: id(), code: text("code").notNull().unique(), nameEn: text("name_en").notNull(), nameAr: text("name_ar").notNull(), altNames: strs("alt_names"), createdAt: created(), updatedAt: updated(),
});
export const wilayats = pgTable("wilayats", {
  id: id(), governorateId: uuid("governorate_id").notNull().references(() => governorates.id), slug: text("slug").notNull().unique(), nameEn: text("name_en").notNull(), nameAr: text("name_ar").notNull(),
  altNames: strs("alt_names"), lat: doublePrecision("lat"), lng: doublePrecision("lng"), coordSource: text("coord_source"),
  timesSearched: integer("times_searched").notNull().default(0), lastSearchedAt: ts("last_searched_at"), createdAt: created(), updatedAt: updated(),
}, (t) => [index().on(t.governorateId)]);
export const geographicAreas = pgTable("geographic_areas", {
  id: id(), kind: text("kind").notNull(), slug: text("slug").notNull().unique(), nameEn: text("name_en").notNull(), nameAr: text("name_ar"), altNames: strs("alt_names"),
  governorateId: uuid("governorate_id").notNull().references(() => governorates.id), wilayatId: uuid("wilayat_id").references(() => wilayats.id),
  lat: doublePrecision("lat"), lng: doublePrecision("lng"), coordSource: text("coord_source"), origin: text("origin").notNull().default("seed"),
  timesSearched: integer("times_searched").notNull().default(0), lastSearchedAt: ts("last_searched_at"), createdAt: created(), updatedAt: updated(),
}, (t) => [index().on(t.wilayatId), index().on(t.governorateId)]);

// ───────────── Sources
export const sourceRegistry = pgTable("source_registry", {
  id: id(), name: text("name").notNull(), url: text("url").notNull(), canonicalKey: text("canonical_key").notNull().unique(), domain: text("domain").notNull(), category: text("category").notNull(),
  status: text("status").notNull().default("discovered"), collectionMethod: text("collection_method").notNull().default("none"),
  permissionStatus: text("permission_status").notNull().default("unknown"), permissionNotes: text("permission_notes"), requiresPayment: boolean("requires_payment").notNull().default(false),
  geographicCoverage: strs("geographic_coverage"), languages: strs("languages"), discoveryMethod: text("discovery_method").notNull().default("seed"), discoveryDepth: integer("discovery_depth").notNull().default(0),
  priority: integer("priority").notNull().default(50), qualityScore: integer("quality_score"), qualityBreakdown: json<Json>("quality_breakdown"),
  lastCheckedAt: ts("last_checked_at"), lastSuccessAt: ts("last_success_at"), notes: text("notes"), aliases: strs("aliases"), isTest: boolean("is_test").notNull().default(false),
  createdAt: created(), updatedAt: updated(), deletedAt: ts("deleted_at"),
}, (t) => [index().on(t.status), index().on(t.domain)]);
export const sourceRelationships = pgTable("source_relationships", {
  id: id(), parentSourceId: uuid("parent_source_id").notNull().references(() => sourceRegistry.id, { onDelete: "cascade" }), childSourceId: uuid("child_source_id").notNull().references(() => sourceRegistry.id, { onDelete: "cascade" }),
  relation: text("relation").notNull(), depth: integer("depth").notNull().default(1), createdAt: created(),
}, (t) => [unique().on(t.parentSourceId, t.childSourceId, t.relation)]);
export const sourceDiscoveryHistory = pgTable("source_discovery_history", {
  id: id(), runId: uuid("run_id"), query: text("query"), parentSourceId: uuid("parent_source_id").references(() => sourceRegistry.id, { onDelete: "set null" }), sourceId: uuid("source_id").references(() => sourceRegistry.id, { onDelete: "set null" }),
  candidateUrl: text("candidate_url"), candidateKey: text("candidate_key"), depth: integer("depth").notNull().default(0), outcome: text("outcome").notNull(), reason: text("reason"), governorateCode: text("governorate_code"), category: text("category"), createdAt: created(),
}, (t) => [index().on(t.createdAt), index().on(t.candidateKey)]);
export const sourcePerformance = pgTable("source_performance", {
  id: id(), sourceId: uuid("source_id").notNull().references(() => sourceRegistry.id, { onDelete: "cascade" }), day: date("day", { mode: "string" }).notNull(),
  attempts: integer("attempts").notNull().default(0), successes: integer("successes").notNull().default(0), listings: integer("listings").notNull().default(0), uniqueListings: integer("unique_listings").notNull().default(0),
  relevantListings: integer("relevant_listings").notNull().default(0), duplicates: integer("duplicates").notNull().default(0), expired: integer("expired").notNull().default(0), costUsd: usd("cost_usd").notNull().default(0), durationMs: integer("duration_ms").notNull().default(0),
}, (t) => [unique().on(t.sourceId, t.day)]);
export const sourceValidationResults = pgTable("source_validation_results", {
  id: id(), sourceId: uuid("source_id").notNull().references(() => sourceRegistry.id, { onDelete: "cascade" }), decision: text("decision").notNull(), checks: json<Json[]>("checks").notNull(), sampleCount: integer("sample_count").notNull().default(0), createdAt: created(),
}, (t) => [index().on(t.sourceId, t.createdAt)]);
export const sourceCollectionConfigs = pgTable("source_collection_configs", {
  id: id(), sourceId: uuid("source_id").notNull().unique().references(() => sourceRegistry.id, { onDelete: "cascade" }), entryUrls: strs("entry_urls"), minIntervalSeconds: integer("min_interval_seconds").notNull().default(10),
  maxPagesPerRun: integer("max_pages_per_run").notNull().default(5), config: json<Json>("config").notNull().default({}), createdAt: created(), updatedAt: updated(),
});

// ───────────── Properties
export const properties = pgTable("properties", {
  id: id(), title: text("title").notNull(), description: text("description"), propertyType: text("property_type"),
  monthlyRentOmr: money("monthly_rent_omr"), originalPrice: money("original_price"), currency: text("currency"), paymentPeriod: text("payment_period"), depositOmr: money("deposit_omr"), commissionOmr: money("commission_omr"), serviceChargesOmr: money("service_charges_omr"),
  areaSqm: money("area_sqm"), governorateId: uuid("governorate_id").references(() => governorates.id), wilayatId: uuid("wilayat_id").references(() => wilayats.id), areaId: uuid("area_id").references(() => geographicAreas.id), address: text("address"),
  lat: doublePrecision("lat"), lng: doublePrecision("lng"), coordAccuracy: text("coord_accuracy").notNull().default("none"),
  advertiserName: text("advertiser_name"), advertiserPhone: text("advertiser_phone"), advertiserType: text("advertiser_type"), publishedAt: ts("published_at"),
  firstDiscoveredAt: ts("first_discovered_at").notNull().defaultNow(), lastCheckedAt: ts("last_checked_at").notNull().defaultNow(), availability: text("availability").notNull().default("unknown"), verification: text("verification").notNull().default("unverified"),
  features: json<Json>("features").notNull().default({}), missingFields: strs("missing_fields"), flags: strs("flags"), needsLocation: boolean("needs_location").notNull().default(true), needsScoring: boolean("needs_scoring").notNull().default(true),
  isTest: boolean("is_test").notNull().default(false), createdAt: created(), updatedAt: updated(), deletedAt: ts("deleted_at"),
}, (t) => [index().on(t.monthlyRentOmr), index().on(t.areaSqm), index().on(t.governorateId), index().on(t.wilayatId), index().on(t.firstDiscoveredAt), index().on(t.advertiserPhone)]);
export const propertySourceRecords = pgTable("property_source_records", {
  id: id(), propertyId: uuid("property_id").references(() => properties.id, { onDelete: "set null" }), sourceId: uuid("source_id").notNull().references(() => sourceRegistry.id), queryId: uuid("query_id"),
  listingId: text("listing_id"), originalUrl: text("original_url").notNull(), canonicalUrl: text("canonical_url").notNull().unique(), rawTitle: text("raw_title").notNull(), rawDescription: text("raw_description"), raw: json<Json>("raw").notNull().default({}),
  contentHash: text("content_hash").notNull(), collectionMethod: text("collection_method").notNull(), processingStatus: text("processing_status").notNull().default("raw"), processingNotes: text("processing_notes"),
  missCount: integer("miss_count").notNull().default(0), firstSeenAt: ts("first_seen_at").notNull().defaultNow(), lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
}, (t) => [index().on(t.propertyId), index().on(t.processingStatus), uniqueIndex("psr_source_listing").on(t.sourceId, t.listingId).where(sql`listing_id is not null`)]);
export const propertyImages = pgTable("property_images", { id: id(), propertyId: uuid("property_id").notNull().references(() => properties.id, { onDelete: "cascade" }), url: text("url").notNull(), displayPermitted: boolean("display_permitted").notNull().default(false), createdAt: created() }, (t) => [unique().on(t.propertyId, t.url)]);
export const propertyHistory = pgTable("property_history", { id: id(), propertyId: uuid("property_id").notNull().references(() => properties.id, { onDelete: "cascade" }), event: text("event").notNull(), field: text("field"), oldValue: text("old_value"), newValue: text("new_value"), sourceRecordId: uuid("source_record_id"), createdAt: created() }, (t) => [index().on(t.propertyId, t.createdAt)]);
export const propertyPriceHistory = pgTable("property_price_history", { id: id(), propertyId: uuid("property_id").notNull().references(() => properties.id, { onDelete: "cascade" }), monthlyRentOmr: money("monthly_rent_omr").notNull(), sourceRecordId: uuid("source_record_id"), observedAt: ts("observed_at").notNull().defaultNow() }, (t) => [index().on(t.propertyId, t.observedAt)]);
export type ScoreCriterion = { key: string; label: string; max: number; points: number | null; grade: "A" | "B" | "C" | "unknown"; detail: string };
export type ScoreComponent = { component: string; weight: number; low: number; high: number; expected: number; grade: string; criteria: ScoreCriterion[] };
export type ScoreNotes = { advantages: string[]; disadvantages: string[]; commercialRisks: string[]; operationalRisks: string[]; missing: string[]; landlordQuestions: { en: string; ar: string }[]; inspection: string[]; negotiation: string | null; recommendation: string; aiExplanation: string | null };
export const propertyScores = pgTable("property_scores", {
  id: id(), projectId: uuid("project_id").notNull().references(() => businessProjects.id, { onDelete: "cascade" }), propertyId: uuid("property_id").notNull().references(() => properties.id, { onDelete: "cascade" }),
  scoreLow: integer("score_low").notNull(), score: integer("score").notNull(), scoreHigh: integer("score_high").notNull(), provisional: boolean("provisional").notNull(), coveragePct: integer("coverage_pct").notNull(), confidence: text("confidence").notNull(),
  classification: text("classification").notNull(), bucket: text("bucket").notNull(), components: json<ScoreComponent[]>("components").notNull(), notes: json<ScoreNotes>("notes").notNull(), createdAt: created(), updatedAt: updated(),
}, (t) => [unique().on(t.projectId, t.propertyId), index().on(t.projectId, t.bucket, t.score)]);
export const propertyEvidence = pgTable("property_evidence", {
  id: id(), propertyId: uuid("property_id").notNull().references(() => properties.id, { onDelete: "cascade" }), projectId: uuid("project_id").references(() => businessProjects.id, { onDelete: "cascade" }), key: text("key").notNull(), value: json<unknown>("value"), grade: text("grade").notNull(), kind: text("kind").notNull(),
  sourceLabel: text("source_label").notNull(), sourceUrl: text("source_url"), observedAt: ts("observed_at").notNull().defaultNow(),
}, (t) => [index().on(t.propertyId, t.key)]);
export const propertyVerifications = pgTable("property_verifications", { id: id(), propertyId: uuid("property_id").notNull().references(() => properties.id, { onDelete: "cascade" }), userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }), field: text("field").notNull(), value: text("value"), notes: text("notes"), createdAt: created() }, (t) => [index().on(t.propertyId)]);
export const propertyInspections = pgTable("property_inspections", { id: id(), propertyId: uuid("property_id").notNull().references(() => properties.id, { onDelete: "cascade" }), projectId: uuid("project_id").notNull().references(() => businessProjects.id, { onDelete: "cascade" }), userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }), result: text("result").notNull(), checklist: json<Json>("checklist").notNull().default({}), notes: text("notes"), visitedAt: ts("visited_at").notNull().defaultNow(), createdAt: created() }, (t) => [index().on(t.propertyId)]);
export const propertyComparisons = pgTable("property_comparisons", { id: id(), projectId: uuid("project_id").notNull().references(() => businessProjects.id, { onDelete: "cascade" }), userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }), name: text("name").notNull(), propertyIds: uuid("property_ids").array().notNull(), createdAt: created() });
export const propertyFinancialAnalysis = pgTable("property_financial_analysis", { id: id(), projectId: uuid("project_id").notNull().references(() => businessProjects.id, { onDelete: "cascade" }), propertyId: uuid("property_id").notNull().references(() => properties.id, { onDelete: "cascade" }), assumptions: json<FinanceAssumptions>("assumptions").notNull(), result: json<Json>("result").notNull(), createdAt: created(), updatedAt: updated() }, (t) => [unique().on(t.projectId, t.propertyId)]);
export const propertyMatchCandidates = pgTable("property_match_candidates", { id: id(), propertyAId: uuid("property_a_id").notNull().references(() => properties.id, { onDelete: "cascade" }), propertyBId: uuid("property_b_id").notNull().references(() => properties.id, { onDelete: "cascade" }), score: doublePrecision("score").notNull(), reasons: strs("reasons"), status: text("status").notNull().default("pending"), createdAt: created() }, (t) => [unique().on(t.propertyAId, t.propertyBId)]);
export const savedProperties = pgTable("saved_properties", { id: id(), userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), projectId: uuid("project_id").notNull().references(() => businessProjects.id, { onDelete: "cascade" }), propertyId: uuid("property_id").notNull().references(() => properties.id, { onDelete: "cascade" }), notes: text("notes"), createdAt: created() }, (t) => [unique().on(t.userId, t.projectId, t.propertyId)]);

// ───────────── Market & location
export const competitors = pgTable("competitors", {
  id: id(), projectId: uuid("project_id").notNull().references(() => businessProjects.id, { onDelete: "cascade" }), name: text("name").notNull(), dedupeKey: text("dedupe_key").notNull(), kind: text("kind").notNull(), url: text("url"), phone: text("phone"), description: text("description"),
  governorateId: uuid("governorate_id").references(() => governorates.id), wilayatId: uuid("wilayat_id").references(() => wilayats.id), lat: doublePrecision("lat"), lng: doublePrecision("lng"), evidenceGrade: text("evidence_grade").notNull().default("C"), sourceLabel: text("source_label").notNull(), sourceUrl: text("source_url"), createdAt: created(), updatedAt: updated(), deletedAt: ts("deleted_at"),
}, (t) => [unique().on(t.projectId, t.dedupeKey)]);
export const pointsOfInterest = pgTable("points_of_interest", { id: id(), externalId: text("external_id").notNull().unique(), provider: text("provider").notNull(), category: text("category").notNull(), name: text("name"), nameAr: text("name_ar"), lat: doublePrecision("lat").notNull(), lng: doublePrecision("lng").notNull(), tags: json<Json>("tags").notNull().default({}), fetchedAt: ts("fetched_at").notNull().defaultNow() }, (t) => [index().on(t.category)]);
export const poiFetches = pgTable("poi_fetches", { id: id(), lat: doublePrecision("lat").notNull(), lng: doublePrecision("lng").notNull(), radiusM: integer("radius_m").notNull(), provider: text("provider").notNull(), count: integer("count").notNull(), createdAt: created() });
export const marketAreas = pgTable("market_areas", { id: id(), projectId: uuid("project_id").notNull().references(() => businessProjects.id, { onDelete: "cascade" }), wilayatId: uuid("wilayat_id").notNull().references(() => wilayats.id), listings: integer("listings").notNull(), withinBudget: integer("within_budget").notNull(), medianRentOmr: money("median_rent_omr"), medianRentPerSqm: money("median_rent_per_sqm"), avgScore: money("avg_score"), competitors: integer("competitors").notNull().default(0), createdAt: created(), updatedAt: updated() }, (t) => [unique().on(t.projectId, t.wilayatId)]);
export const marketAnalysis = pgTable("market_analysis", { id: id(), projectId: uuid("project_id").notNull().references(() => businessProjects.id, { onDelete: "cascade" }), periodStart: date("period_start", { mode: "string" }).notNull(), periodEnd: date("period_end", { mode: "string" }).notNull(), metrics: json<Json>("metrics").notNull(), createdAt: created() });

// ───────────── Search
export const searchKeywords = pgTable("search_keywords", {
  id: id(), keyword: text("keyword").notNull(), language: text("language").notNull(), purpose: text("purpose").notNull().default("property"), projectId: uuid("project_id").references(() => businessProjects.id, { onDelete: "cascade" }), origin: text("origin").notNull().default("seed"), status: text("status").notNull().default("active"),
  executions: integer("executions").notNull().default(0), resultsCount: integer("results_count").notNull().default(0), relevantCount: integer("relevant_count").notNull().default(0), uniqueCount: integer("unique_count").notNull().default(0), successes: integer("successes").notNull().default(0), performanceScore: integer("performance_score"), lastExecutedAt: ts("last_executed_at"), createdAt: created(), updatedAt: updated(),
}, (t) => [unique().on(t.keyword, t.purpose)]);
export const searchExecutions = pgTable("search_executions", { id: id(), projectId: uuid("project_id").references(() => businessProjects.id, { onDelete: "cascade" }), runId: uuid("run_id"), status: text("status").notNull(), planned: integer("planned").notNull().default(0), executed: integer("executed").notNull().default(0), failed: integer("failed").notNull().default(0), results: integer("results").notNull().default(0), newListings: integer("new_listings").notNull().default(0), allocation: json<Json>("allocation"), startedAt: ts("started_at").notNull().defaultNow(), finishedAt: ts("finished_at") });
export const searchQueryHistory = pgTable("search_query_history", {
  id: id(), executionId: uuid("execution_id").notNull().references(() => searchExecutions.id, { onDelete: "cascade" }), keywordId: uuid("keyword_id").references(() => searchKeywords.id, { onDelete: "set null" }), sourceId: uuid("source_id").references(() => sourceRegistry.id, { onDelete: "set null" }), experimentId: uuid("experiment_id"), wilayatId: uuid("wilayat_id").references(() => wilayats.id), governorateId: uuid("governorate_id").references(() => governorates.id),
  query: text("query").notNull(), strategy: text("strategy").notNull(), status: text("status").notNull().default("planned"), resultsCount: integer("results_count").notNull().default(0), relevantCount: integer("relevant_count").notNull().default(0), uniqueCount: integer("unique_count").notNull().default(0), costUsd: usd("cost_usd").notNull().default(0), durationMs: integer("duration_ms"), error: text("error"), createdAt: created(), executedAt: ts("executed_at"),
}, (t) => [index().on(t.executionId, t.status), index().on(t.executedAt)]);

// ───────────── Leads & communication
export const offMarketLeads = pgTable("off_market_leads", { id: id(), projectId: uuid("project_id").notNull().references(() => businessProjects.id, { onDelete: "cascade" }), name: text("name").notNull(), kind: text("kind").notNull(), url: text("url"), dedupeKey: text("dedupe_key").notNull(), phone: text("phone"), email: text("email"), governorateId: uuid("governorate_id").references(() => governorates.id), wilayatId: uuid("wilayat_id").references(() => wilayats.id), status: text("status").notNull().default("unverified_lead"), confidence: text("confidence").notNull().default("C"), notes: text("notes"), sourceUrl: text("source_url"), createdAt: created(), updatedAt: updated(), deletedAt: ts("deleted_at") }, (t) => [unique().on(t.projectId, t.dedupeKey)]);
export const communicationDrafts = pgTable("communication_drafts", { id: id(), projectId: uuid("project_id").notNull().references(() => businessProjects.id, { onDelete: "cascade" }), propertyId: uuid("property_id").references(() => properties.id, { onDelete: "cascade" }), leadId: uuid("lead_id").references(() => offMarketLeads.id, { onDelete: "cascade" }), recipient: text("recipient"), bodyEn: text("body_en").notNull(), bodyAr: text("body_ar").notNull(), status: text("status").notNull().default("draft"), createdAt: created(), updatedAt: updated() });
export const communicationApprovals = pgTable("communication_approvals", { id: id(), draftId: uuid("draft_id").notNull().references(() => communicationDrafts.id, { onDelete: "cascade" }), userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }), decision: text("decision").notNull(), recipient: text("recipient").notNull(), language: text("language").notNull(), messageHash: text("message_hash").notNull(), createdAt: created() });

// ───────────── Agents & automation
export const agents = pgTable("agents", { id: id(), key: text("key").notNull().unique(), number: integer("number").notNull(), name: text("name").notNull(), responsibility: text("responsibility").notNull(), enabled: boolean("enabled").notNull().default(true), createdAt: created(), updatedAt: updated() });
export const workflowRuns = pgTable("workflow_runs", { id: id(), workflow: text("workflow").notNull(), trigger: text("trigger").notNull(), status: text("status").notNull().default("running"), runDay: date("run_day", { mode: "string" }).notNull(), cancelRequested: boolean("cancel_requested").notNull().default(false), heartbeatAt: ts("heartbeat_at").notNull().defaultNow(), summary: json<Json>("summary"), error: text("error"), startedAt: ts("started_at").notNull().defaultNow(), finishedAt: ts("finished_at") }, (t) => [uniqueIndex("one_running_workflow").on(t.workflow).where(sql`status = 'running'`), index().on(t.workflow, t.startedAt)]);
export const agentTasks = pgTable("agent_tasks", { id: id(), runId: uuid("run_id").notNull().references(() => workflowRuns.id, { onDelete: "cascade" }), step: text("step").notNull(), agentKey: text("agent_key").notNull(), status: text("status").notNull().default("queued"), attempt: integer("attempt").notNull().default(0), maxAttempts: integer("max_attempts").notNull().default(3), result: json<Json>("result"), error: text("error"), errorClass: text("error_class"), createdAt: created(), startedAt: ts("started_at"), finishedAt: ts("finished_at") }, (t) => [unique().on(t.runId, t.step), index().on(t.status)]);
export const agentExecutions = pgTable("agent_executions", { id: id(), agentKey: text("agent_key").notNull(), taskId: uuid("task_id").references(() => agentTasks.id, { onDelete: "set null" }), status: text("status").notNull().default("running"), startedAt: ts("started_at").notNull().defaultNow(), finishedAt: ts("finished_at"), durationMs: integer("duration_ms"), costUsd: usd("cost_usd").notNull().default(0), apiRequests: integer("api_requests").notNull().default(0), error: text("error") }, (t) => [index().on(t.agentKey, t.startedAt)]);
export const agentActivityLogs = pgTable("agent_activity_logs", { id: id(), agentKey: text("agent_key").notNull(), executionId: uuid("execution_id"), level: text("level").notNull().default("info"), message: text("message").notNull(), data: json<Json>("data"), createdAt: created() }, (t) => [index().on(t.createdAt), index().on(t.agentKey, t.createdAt)]);
export const agentLearningHistory = pgTable("agent_learning_history", { id: id(), day: date("day", { mode: "string" }).notNull(), kind: text("kind").notNull(), subject: text("subject").notNull(), change: text("change").notNull(), evidence: json<Json>("evidence").notNull(), createdAt: created() }, (t) => [index().on(t.day)]);
export type StrategyConfig = { allocation: { proven: number; exploration: number; experimental: number }; queriesPerRun: number; pausedKeywordIds: string[]; sourcePriorities: Record<string, number> };
export const strategyVersions = pgTable("strategy_versions", { id: id(), version: integer("version").notNull().unique(), config: json<StrategyConfig>("config").notNull(), reason: text("reason").notNull(), createdBy: text("created_by").notNull(), isActive: boolean("is_active").notNull().default(false), rolledBackFrom: integer("rolled_back_from"), createdAt: created() }, (t) => [uniqueIndex("one_active_strategy").on(t.isActive).where(sql`is_active`)]);
export const learningExperiments = pgTable("learning_experiments", { id: id(), hypothesis: text("hypothesis").notNull(), strategy: text("strategy").notNull(), keywordId: uuid("keyword_id").references(() => searchKeywords.id, { onDelete: "set null" }), previousConfig: json<Json>("previous_config").notNull(), newConfig: json<Json>("new_config").notNull(), rollbackConfig: json<Json>("rollback_config").notNull(), status: text("status").notNull().default("running"), targetSamples: integer("target_samples").notNull(), baselineRate: doublePrecision("baseline_rate"), resultRate: doublePrecision("result_rate"), results: json<Json>("results"), costUsd: usd("cost_usd").notNull().default(0), improvementPct: doublePrecision("improvement_pct"), decision: text("decision"), createdAt: created(), finishedAt: ts("finished_at") }, (t) => [index().on(t.status)]);

// ───────────── Reports, feedback, operations
export const dailyReports = pgTable("daily_reports", { id: id(), projectId: uuid("project_id").references(() => businessProjects.id, { onDelete: "cascade" }), day: date("day", { mode: "string" }).notNull(), kind: text("kind").notNull(), content: json<Json>("content").notNull(), createdAt: created(), updatedAt: updated() }, (t) => [unique("daily_report_key").on(t.projectId, t.day, t.kind).nullsNotDistinct()]);
export const weeklyReports = pgTable("weekly_reports", { id: id(), projectId: uuid("project_id").notNull().references(() => businessProjects.id, { onDelete: "cascade" }), weekStart: date("week_start", { mode: "string" }).notNull(), content: json<Json>("content").notNull(), createdAt: created(), updatedAt: updated() }, (t) => [unique().on(t.projectId, t.weekStart)]);
export const userFeedback = pgTable("user_feedback", { id: id(), userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }), projectId: uuid("project_id").notNull().references(() => businessProjects.id, { onDelete: "cascade" }), propertyId: uuid("property_id").references(() => properties.id, { onDelete: "cascade" }), kind: text("kind").notNull(), rating: integer("rating"), reason: text("reason"), createdAt: created() }, (t) => [index().on(t.projectId, t.kind)]);
export const scoringSuggestions = pgTable("scoring_suggestions", { id: id(), projectId: uuid("project_id").notNull().references(() => businessProjects.id, { onDelete: "cascade" }), currentWeights: json<Record<string, number>>("current_weights").notNull(), proposedWeights: json<Record<string, number>>("proposed_weights").notNull(), evidence: json<Json>("evidence").notNull(), status: text("status").notNull().default("pending"), decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }), decidedAt: ts("decided_at"), createdAt: created() });
export const notifications = pgTable("notifications", { id: id(), level: text("level").notNull().default("info"), title: text("title").notNull(), body: text("body"), href: text("href"), dedupeKey: text("dedupe_key").unique(), readAt: ts("read_at"), createdAt: created() }, (t) => [index().on(t.createdAt)]);
export const apiUsage = pgTable("api_usage", { id: id(), provider: text("provider").notNull(), category: text("category").notNull(), operation: text("operation").notNull(), model: text("model"), agentKey: text("agent_key"), requests: integer("requests").notNull().default(1), inputTokens: integer("input_tokens").notNull().default(0), outputTokens: integer("output_tokens").notNull().default(0), costUsd: usd("cost_usd").notNull().default(0), status: text("status").notNull().default("ok"), createdAt: created() }, (t) => [index().on(t.createdAt), index().on(t.category, t.createdAt)]);
export const systemSettings = pgTable("system_settings", { key: text("key").primaryKey(), value: json<unknown>("value").notNull(), updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }), updatedAt: updated() });
export const auditLogs = pgTable("audit_logs", { id: id(), userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }), actor: text("actor").notNull(), action: text("action").notNull(), entity: text("entity"), entityId: text("entity_id"), detail: json<Json>("detail"), ip: text("ip"), createdAt: created() }, (t) => [index().on(t.createdAt)]);
