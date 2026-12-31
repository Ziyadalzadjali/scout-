CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE TABLE "agent_activity_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_key" text NOT NULL,
	"execution_id" uuid,
	"level" text DEFAULT 'info' NOT NULL,
	"message" text NOT NULL,
	"data" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "agent_executions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_key" text NOT NULL,
	"task_id" uuid,
	"status" text DEFAULT 'running' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"duration_ms" integer,
	"cost_usd" numeric(12, 6) DEFAULT 0 NOT NULL,
	"api_requests" integer DEFAULT 0 NOT NULL,
	"error" text
);

CREATE TABLE "agent_learning_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"day" date NOT NULL,
	"kind" text NOT NULL,
	"subject" text NOT NULL,
	"change" text NOT NULL,
	"evidence" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "agent_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"step" text NOT NULL,
	"agent_key" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempt" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 3 NOT NULL,
	"result" jsonb,
	"error" text,
	"error_class" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "agent_tasks_run_id_step_unique" UNIQUE("run_id","step")
);

CREATE TABLE "agents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"number" integer NOT NULL,
	"name" text NOT NULL,
	"responsibility" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agents_key_unique" UNIQUE("key")
);

CREATE TABLE "api_usage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"category" text NOT NULL,
	"operation" text NOT NULL,
	"model" text,
	"agent_key" text,
	"requests" integer DEFAULT 1 NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"cost_usd" numeric(12, 6) DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'ok' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"entity" text,
	"entity_id" text,
	"detail" jsonb,
	"ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "business_projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"name_ar" text,
	"description" text DEFAULT '' NOT NULL,
	"activities" text[] DEFAULT '{}'::text[] NOT NULL,
	"target_customers" text[] DEFAULT '{}'::text[] NOT NULL,
	"country" text DEFAULT 'OM' NOT NULL,
	"governorate_codes" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "business_projects_slug_unique" UNIQUE("slug")
);

CREATE TABLE "communication_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"draft_id" uuid NOT NULL,
	"user_id" uuid,
	"decision" text NOT NULL,
	"recipient" text NOT NULL,
	"language" text NOT NULL,
	"message_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "communication_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"property_id" uuid,
	"lead_id" uuid,
	"recipient" text,
	"body_en" text NOT NULL,
	"body_ar" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "competitors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"dedupe_key" text NOT NULL,
	"kind" text NOT NULL,
	"url" text,
	"phone" text,
	"description" text,
	"governorate_id" uuid,
	"wilayat_id" uuid,
	"lat" double precision,
	"lng" double precision,
	"evidence_grade" text DEFAULT 'C' NOT NULL,
	"source_label" text NOT NULL,
	"source_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "competitors_project_id_dedupe_key_unique" UNIQUE("project_id","dedupe_key")
);

CREATE TABLE "daily_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid,
	"day" date NOT NULL,
	"kind" text NOT NULL,
	"content" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "daily_report_key" UNIQUE NULLS NOT DISTINCT("project_id","day","kind")
);

CREATE TABLE "geographic_areas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"slug" text NOT NULL,
	"name_en" text NOT NULL,
	"name_ar" text,
	"alt_names" text[] DEFAULT '{}'::text[] NOT NULL,
	"governorate_id" uuid NOT NULL,
	"wilayat_id" uuid,
	"lat" double precision,
	"lng" double precision,
	"coord_source" text,
	"origin" text DEFAULT 'seed' NOT NULL,
	"times_searched" integer DEFAULT 0 NOT NULL,
	"last_searched_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "geographic_areas_slug_unique" UNIQUE("slug")
);

CREATE TABLE "governorates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name_en" text NOT NULL,
	"name_ar" text NOT NULL,
	"alt_names" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "governorates_code_unique" UNIQUE("code")
);

CREATE TABLE "learning_experiments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hypothesis" text NOT NULL,
	"strategy" text NOT NULL,
	"keyword_id" uuid,
	"previous_config" jsonb NOT NULL,
	"new_config" jsonb NOT NULL,
	"rollback_config" jsonb NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"target_samples" integer NOT NULL,
	"baseline_rate" double precision,
	"result_rate" double precision,
	"results" jsonb,
	"cost_usd" numeric(12, 6) DEFAULT 0 NOT NULL,
	"improvement_pct" double precision,
	"decision" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);

CREATE TABLE "market_analysis" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"metrics" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "market_areas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"wilayat_id" uuid NOT NULL,
	"listings" integer NOT NULL,
	"within_budget" integer NOT NULL,
	"median_rent_omr" numeric(12, 3),
	"median_rent_per_sqm" numeric(12, 3),
	"avg_score" numeric(12, 3),
	"competitors" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_areas_project_id_wilayat_id_unique" UNIQUE("project_id","wilayat_id")
);

CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"level" text DEFAULT 'info' NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"href" text,
	"dedupe_key" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notifications_dedupe_key_unique" UNIQUE("dedupe_key")
);

CREATE TABLE "off_market_leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"url" text,
	"dedupe_key" text NOT NULL,
	"phone" text,
	"email" text,
	"governorate_id" uuid,
	"wilayat_id" uuid,
	"status" text DEFAULT 'unverified_lead' NOT NULL,
	"confidence" text DEFAULT 'C' NOT NULL,
	"notes" text,
	"source_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "off_market_leads_project_id_dedupe_key_unique" UNIQUE("project_id","dedupe_key")
);

CREATE TABLE "poi_fetches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"radius_m" integer NOT NULL,
	"provider" text NOT NULL,
	"count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "points_of_interest" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"external_id" text NOT NULL,
	"provider" text NOT NULL,
	"category" text NOT NULL,
	"name" text,
	"name_ar" text,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"tags" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "points_of_interest_external_id_unique" UNIQUE("external_id")
);

CREATE TABLE "project_scoring_weights" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"component" text NOT NULL,
	"weight" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_scoring_weights_project_id_component_unique" UNIQUE("project_id","component")
);

CREATE TABLE "project_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"rent_budget_omr" numeric(12, 3) NOT NULL,
	"negotiation_ceiling_omr" numeric(12, 3) NOT NULL,
	"target_area_sqm" numeric(12, 3) NOT NULL,
	"min_area_sqm" numeric(12, 3) NOT NULL,
	"max_area_sqm" numeric(12, 3) NOT NULL,
	"property_types" text[] DEFAULT '{}'::text[] NOT NULL,
	"required_infrastructure" text[] DEFAULT '{}'::text[] NOT NULL,
	"location_criteria" jsonb NOT NULL,
	"finance_assumptions" jsonb NOT NULL,
	"search_frequency" text DEFAULT 'daily' NOT NULL,
	"research_budget_usd_monthly" numeric(12, 6) DEFAULT 5 NOT NULL,
	"ai_assumptions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"assumptions_approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_settings_project_id_unique" UNIQUE("project_id")
);

CREATE TABLE "properties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"property_type" text,
	"monthly_rent_omr" numeric(12, 3),
	"original_price" numeric(12, 3),
	"currency" text,
	"payment_period" text,
	"deposit_omr" numeric(12, 3),
	"commission_omr" numeric(12, 3),
	"service_charges_omr" numeric(12, 3),
	"area_sqm" numeric(12, 3),
	"governorate_id" uuid,
	"wilayat_id" uuid,
	"area_id" uuid,
	"address" text,
	"lat" double precision,
	"lng" double precision,
	"coord_accuracy" text DEFAULT 'none' NOT NULL,
	"advertiser_name" text,
	"advertiser_phone" text,
	"advertiser_type" text,
	"published_at" timestamp with time zone,
	"first_discovered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"availability" text DEFAULT 'unknown' NOT NULL,
	"verification" text DEFAULT 'unverified' NOT NULL,
	"features" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"missing_fields" text[] DEFAULT '{}'::text[] NOT NULL,
	"flags" text[] DEFAULT '{}'::text[] NOT NULL,
	"needs_location" boolean DEFAULT true NOT NULL,
	"needs_scoring" boolean DEFAULT true NOT NULL,
	"is_test" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);

CREATE TABLE "property_comparisons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid,
	"name" text NOT NULL,
	"property_ids" uuid[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "property_evidence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"property_id" uuid NOT NULL,
	"project_id" uuid,
	"key" text NOT NULL,
	"value" jsonb,
	"grade" text NOT NULL,
	"kind" text NOT NULL,
	"source_label" text NOT NULL,
	"source_url" text,
	"observed_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "property_financial_analysis" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"assumptions" jsonb NOT NULL,
	"result" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "property_financial_analysis_project_id_property_id_unique" UNIQUE("project_id","property_id")
);

CREATE TABLE "property_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"property_id" uuid NOT NULL,
	"event" text NOT NULL,
	"field" text,
	"old_value" text,
	"new_value" text,
	"source_record_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "property_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"property_id" uuid NOT NULL,
	"url" text NOT NULL,
	"display_permitted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "property_images_property_id_url_unique" UNIQUE("property_id","url")
);

CREATE TABLE "property_inspections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"property_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid,
	"result" text NOT NULL,
	"checklist" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"notes" text,
	"visited_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "property_match_candidates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"property_a_id" uuid NOT NULL,
	"property_b_id" uuid NOT NULL,
	"score" double precision NOT NULL,
	"reasons" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "property_match_candidates_property_a_id_property_b_id_unique" UNIQUE("property_a_id","property_b_id")
);

CREATE TABLE "property_price_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"property_id" uuid NOT NULL,
	"monthly_rent_omr" numeric(12, 3) NOT NULL,
	"source_record_id" uuid,
	"observed_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "property_scores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"score_low" integer NOT NULL,
	"score" integer NOT NULL,
	"score_high" integer NOT NULL,
	"provisional" boolean NOT NULL,
	"coverage_pct" integer NOT NULL,
	"confidence" text NOT NULL,
	"classification" text NOT NULL,
	"bucket" text NOT NULL,
	"components" jsonb NOT NULL,
	"notes" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "property_scores_project_id_property_id_unique" UNIQUE("project_id","property_id")
);

CREATE TABLE "property_source_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"property_id" uuid,
	"source_id" uuid NOT NULL,
	"query_id" uuid,
	"listing_id" text,
	"original_url" text NOT NULL,
	"canonical_url" text NOT NULL,
	"raw_title" text NOT NULL,
	"raw_description" text,
	"raw" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"content_hash" text NOT NULL,
	"collection_method" text NOT NULL,
	"processing_status" text DEFAULT 'raw' NOT NULL,
	"processing_notes" text,
	"miss_count" integer DEFAULT 0 NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "property_source_records_canonical_url_unique" UNIQUE("canonical_url")
);

CREATE TABLE "property_verifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"property_id" uuid NOT NULL,
	"user_id" uuid,
	"field" text NOT NULL,
	"value" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roles_name_unique" UNIQUE("name")
);

CREATE TABLE "saved_properties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_properties_user_id_project_id_property_id_unique" UNIQUE("user_id","project_id","property_id")
);

CREATE TABLE "scoring_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"current_weights" jsonb NOT NULL,
	"proposed_weights" jsonb NOT NULL,
	"evidence" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "search_executions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid,
	"run_id" uuid,
	"status" text NOT NULL,
	"planned" integer DEFAULT 0 NOT NULL,
	"executed" integer DEFAULT 0 NOT NULL,
	"failed" integer DEFAULT 0 NOT NULL,
	"results" integer DEFAULT 0 NOT NULL,
	"new_listings" integer DEFAULT 0 NOT NULL,
	"allocation" jsonb,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);

CREATE TABLE "search_keywords" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"keyword" text NOT NULL,
	"language" text NOT NULL,
	"purpose" text DEFAULT 'property' NOT NULL,
	"project_id" uuid,
	"origin" text DEFAULT 'seed' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"executions" integer DEFAULT 0 NOT NULL,
	"results_count" integer DEFAULT 0 NOT NULL,
	"relevant_count" integer DEFAULT 0 NOT NULL,
	"unique_count" integer DEFAULT 0 NOT NULL,
	"successes" integer DEFAULT 0 NOT NULL,
	"performance_score" integer,
	"last_executed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "search_keywords_keyword_purpose_unique" UNIQUE("keyword","purpose")
);

CREATE TABLE "search_query_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"execution_id" uuid NOT NULL,
	"keyword_id" uuid,
	"source_id" uuid,
	"experiment_id" uuid,
	"wilayat_id" uuid,
	"governorate_id" uuid,
	"query" text NOT NULL,
	"strategy" text NOT NULL,
	"status" text DEFAULT 'planned' NOT NULL,
	"results_count" integer DEFAULT 0 NOT NULL,
	"relevant_count" integer DEFAULT 0 NOT NULL,
	"unique_count" integer DEFAULT 0 NOT NULL,
	"cost_usd" numeric(12, 6) DEFAULT 0 NOT NULL,
	"duration_ms" integer,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"executed_at" timestamp with time zone
);

CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);

CREATE TABLE "source_collection_configs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" uuid NOT NULL,
	"entry_urls" text[] DEFAULT '{}'::text[] NOT NULL,
	"min_interval_seconds" integer DEFAULT 10 NOT NULL,
	"max_pages_per_run" integer DEFAULT 5 NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "source_collection_configs_source_id_unique" UNIQUE("source_id")
);

CREATE TABLE "source_discovery_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid,
	"query" text,
	"parent_source_id" uuid,
	"source_id" uuid,
	"candidate_url" text,
	"candidate_key" text,
	"depth" integer DEFAULT 0 NOT NULL,
	"outcome" text NOT NULL,
	"reason" text,
	"governorate_code" text,
	"category" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "source_performance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" uuid NOT NULL,
	"day" date NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"successes" integer DEFAULT 0 NOT NULL,
	"listings" integer DEFAULT 0 NOT NULL,
	"unique_listings" integer DEFAULT 0 NOT NULL,
	"relevant_listings" integer DEFAULT 0 NOT NULL,
	"duplicates" integer DEFAULT 0 NOT NULL,
	"expired" integer DEFAULT 0 NOT NULL,
	"cost_usd" numeric(12, 6) DEFAULT 0 NOT NULL,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "source_performance_source_id_day_unique" UNIQUE("source_id","day")
);

CREATE TABLE "source_registry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"canonical_key" text NOT NULL,
	"domain" text NOT NULL,
	"category" text NOT NULL,
	"status" text DEFAULT 'discovered' NOT NULL,
	"collection_method" text DEFAULT 'none' NOT NULL,
	"permission_status" text DEFAULT 'unknown' NOT NULL,
	"permission_notes" text,
	"requires_payment" boolean DEFAULT false NOT NULL,
	"geographic_coverage" text[] DEFAULT '{}'::text[] NOT NULL,
	"languages" text[] DEFAULT '{}'::text[] NOT NULL,
	"discovery_method" text DEFAULT 'seed' NOT NULL,
	"discovery_depth" integer DEFAULT 0 NOT NULL,
	"priority" integer DEFAULT 50 NOT NULL,
	"quality_score" integer,
	"quality_breakdown" jsonb,
	"last_checked_at" timestamp with time zone,
	"last_success_at" timestamp with time zone,
	"notes" text,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"is_test" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "source_registry_canonical_key_unique" UNIQUE("canonical_key")
);

CREATE TABLE "source_relationships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parent_source_id" uuid NOT NULL,
	"child_source_id" uuid NOT NULL,
	"relation" text NOT NULL,
	"depth" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "source_relationships_parent_source_id_child_source_id_relation_unique" UNIQUE("parent_source_id","child_source_id","relation")
);

CREATE TABLE "source_validation_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" uuid NOT NULL,
	"decision" text NOT NULL,
	"checks" jsonb NOT NULL,
	"sample_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "strategy_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version" integer NOT NULL,
	"config" jsonb NOT NULL,
	"reason" text NOT NULL,
	"created_by" text NOT NULL,
	"is_active" boolean DEFAULT false NOT NULL,
	"rolled_back_from" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "strategy_versions_version_unique" UNIQUE("version")
);

CREATE TABLE "system_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "user_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"project_id" uuid NOT NULL,
	"property_id" uuid,
	"kind" text NOT NULL,
	"rating" integer,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "user_roles" (
	"user_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_roles_user_id_role_id_pk" PRIMARY KEY("user_id","role_id")
);

CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"failed_logins" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);

CREATE TABLE "weekly_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"content" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "weekly_reports_project_id_week_start_unique" UNIQUE("project_id","week_start")
);

CREATE TABLE "wilayats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"governorate_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"name_en" text NOT NULL,
	"name_ar" text NOT NULL,
	"alt_names" text[] DEFAULT '{}'::text[] NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"coord_source" text,
	"times_searched" integer DEFAULT 0 NOT NULL,
	"last_searched_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wilayats_slug_unique" UNIQUE("slug")
);

CREATE TABLE "workflow_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workflow" text NOT NULL,
	"trigger" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"run_day" date NOT NULL,
	"cancel_requested" boolean DEFAULT false NOT NULL,
	"heartbeat_at" timestamp with time zone DEFAULT now() NOT NULL,
	"summary" jsonb,
	"error" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);

ALTER TABLE "agent_executions" ADD CONSTRAINT "agent_executions_task_id_agent_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."agent_tasks"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "agent_tasks" ADD CONSTRAINT "agent_tasks_run_id_workflow_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."workflow_runs"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "business_projects" ADD CONSTRAINT "business_projects_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "communication_approvals" ADD CONSTRAINT "communication_approvals_draft_id_communication_drafts_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."communication_drafts"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "communication_approvals" ADD CONSTRAINT "communication_approvals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "communication_drafts" ADD CONSTRAINT "communication_drafts_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "communication_drafts" ADD CONSTRAINT "communication_drafts_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "communication_drafts" ADD CONSTRAINT "communication_drafts_lead_id_off_market_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."off_market_leads"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "competitors" ADD CONSTRAINT "competitors_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "competitors" ADD CONSTRAINT "competitors_governorate_id_governorates_id_fk" FOREIGN KEY ("governorate_id") REFERENCES "public"."governorates"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "competitors" ADD CONSTRAINT "competitors_wilayat_id_wilayats_id_fk" FOREIGN KEY ("wilayat_id") REFERENCES "public"."wilayats"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "daily_reports" ADD CONSTRAINT "daily_reports_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "geographic_areas" ADD CONSTRAINT "geographic_areas_governorate_id_governorates_id_fk" FOREIGN KEY ("governorate_id") REFERENCES "public"."governorates"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "geographic_areas" ADD CONSTRAINT "geographic_areas_wilayat_id_wilayats_id_fk" FOREIGN KEY ("wilayat_id") REFERENCES "public"."wilayats"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "learning_experiments" ADD CONSTRAINT "learning_experiments_keyword_id_search_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."search_keywords"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "market_analysis" ADD CONSTRAINT "market_analysis_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "market_areas" ADD CONSTRAINT "market_areas_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "market_areas" ADD CONSTRAINT "market_areas_wilayat_id_wilayats_id_fk" FOREIGN KEY ("wilayat_id") REFERENCES "public"."wilayats"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "off_market_leads" ADD CONSTRAINT "off_market_leads_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "off_market_leads" ADD CONSTRAINT "off_market_leads_governorate_id_governorates_id_fk" FOREIGN KEY ("governorate_id") REFERENCES "public"."governorates"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "off_market_leads" ADD CONSTRAINT "off_market_leads_wilayat_id_wilayats_id_fk" FOREIGN KEY ("wilayat_id") REFERENCES "public"."wilayats"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "project_scoring_weights" ADD CONSTRAINT "project_scoring_weights_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "project_settings" ADD CONSTRAINT "project_settings_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "properties" ADD CONSTRAINT "properties_governorate_id_governorates_id_fk" FOREIGN KEY ("governorate_id") REFERENCES "public"."governorates"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "properties" ADD CONSTRAINT "properties_wilayat_id_wilayats_id_fk" FOREIGN KEY ("wilayat_id") REFERENCES "public"."wilayats"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "properties" ADD CONSTRAINT "properties_area_id_geographic_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."geographic_areas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "property_comparisons" ADD CONSTRAINT "property_comparisons_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "property_comparisons" ADD CONSTRAINT "property_comparisons_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "property_evidence" ADD CONSTRAINT "property_evidence_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "property_evidence" ADD CONSTRAINT "property_evidence_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "property_financial_analysis" ADD CONSTRAINT "property_financial_analysis_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "property_financial_analysis" ADD CONSTRAINT "property_financial_analysis_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "property_history" ADD CONSTRAINT "property_history_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "property_images" ADD CONSTRAINT "property_images_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "property_inspections" ADD CONSTRAINT "property_inspections_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "property_inspections" ADD CONSTRAINT "property_inspections_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "property_inspections" ADD CONSTRAINT "property_inspections_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "property_match_candidates" ADD CONSTRAINT "property_match_candidates_property_a_id_properties_id_fk" FOREIGN KEY ("property_a_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "property_match_candidates" ADD CONSTRAINT "property_match_candidates_property_b_id_properties_id_fk" FOREIGN KEY ("property_b_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "property_price_history" ADD CONSTRAINT "property_price_history_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "property_scores" ADD CONSTRAINT "property_scores_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "property_scores" ADD CONSTRAINT "property_scores_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "property_source_records" ADD CONSTRAINT "property_source_records_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "property_source_records" ADD CONSTRAINT "property_source_records_source_id_source_registry_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."source_registry"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "property_verifications" ADD CONSTRAINT "property_verifications_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "property_verifications" ADD CONSTRAINT "property_verifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "saved_properties" ADD CONSTRAINT "saved_properties_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "saved_properties" ADD CONSTRAINT "saved_properties_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "saved_properties" ADD CONSTRAINT "saved_properties_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "scoring_suggestions" ADD CONSTRAINT "scoring_suggestions_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "scoring_suggestions" ADD CONSTRAINT "scoring_suggestions_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "search_executions" ADD CONSTRAINT "search_executions_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "search_keywords" ADD CONSTRAINT "search_keywords_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "search_query_history" ADD CONSTRAINT "search_query_history_execution_id_search_executions_id_fk" FOREIGN KEY ("execution_id") REFERENCES "public"."search_executions"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "search_query_history" ADD CONSTRAINT "search_query_history_keyword_id_search_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."search_keywords"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "search_query_history" ADD CONSTRAINT "search_query_history_source_id_source_registry_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."source_registry"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "search_query_history" ADD CONSTRAINT "search_query_history_wilayat_id_wilayats_id_fk" FOREIGN KEY ("wilayat_id") REFERENCES "public"."wilayats"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "search_query_history" ADD CONSTRAINT "search_query_history_governorate_id_governorates_id_fk" FOREIGN KEY ("governorate_id") REFERENCES "public"."governorates"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "source_collection_configs" ADD CONSTRAINT "source_collection_configs_source_id_source_registry_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."source_registry"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "source_discovery_history" ADD CONSTRAINT "source_discovery_history_parent_source_id_source_registry_id_fk" FOREIGN KEY ("parent_source_id") REFERENCES "public"."source_registry"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "source_discovery_history" ADD CONSTRAINT "source_discovery_history_source_id_source_registry_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."source_registry"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "source_performance" ADD CONSTRAINT "source_performance_source_id_source_registry_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."source_registry"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "source_relationships" ADD CONSTRAINT "source_relationships_parent_source_id_source_registry_id_fk" FOREIGN KEY ("parent_source_id") REFERENCES "public"."source_registry"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "source_relationships" ADD CONSTRAINT "source_relationships_child_source_id_source_registry_id_fk" FOREIGN KEY ("child_source_id") REFERENCES "public"."source_registry"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "source_validation_results" ADD CONSTRAINT "source_validation_results_source_id_source_registry_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."source_registry"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "user_feedback" ADD CONSTRAINT "user_feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "user_feedback" ADD CONSTRAINT "user_feedback_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "user_feedback" ADD CONSTRAINT "user_feedback_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "weekly_reports" ADD CONSTRAINT "weekly_reports_project_id_business_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."business_projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "wilayats" ADD CONSTRAINT "wilayats_governorate_id_governorates_id_fk" FOREIGN KEY ("governorate_id") REFERENCES "public"."governorates"("id") ON DELETE no action ON UPDATE no action;
CREATE INDEX "agent_activity_logs_created_at_index" ON "agent_activity_logs" USING btree ("created_at");
CREATE INDEX "agent_activity_logs_agent_key_created_at_index" ON "agent_activity_logs" USING btree ("agent_key","created_at");
CREATE INDEX "agent_executions_agent_key_started_at_index" ON "agent_executions" USING btree ("agent_key","started_at");
CREATE INDEX "agent_learning_history_day_index" ON "agent_learning_history" USING btree ("day");
CREATE INDEX "agent_tasks_status_index" ON "agent_tasks" USING btree ("status");
CREATE INDEX "api_usage_created_at_index" ON "api_usage" USING btree ("created_at");
CREATE INDEX "api_usage_category_created_at_index" ON "api_usage" USING btree ("category","created_at");
CREATE INDEX "audit_logs_created_at_index" ON "audit_logs" USING btree ("created_at");
CREATE INDEX "geographic_areas_wilayat_id_index" ON "geographic_areas" USING btree ("wilayat_id");
CREATE INDEX "geographic_areas_governorate_id_index" ON "geographic_areas" USING btree ("governorate_id");
CREATE INDEX "learning_experiments_status_index" ON "learning_experiments" USING btree ("status");
CREATE INDEX "notifications_created_at_index" ON "notifications" USING btree ("created_at");
CREATE INDEX "points_of_interest_category_index" ON "points_of_interest" USING btree ("category");
CREATE INDEX "properties_monthly_rent_omr_index" ON "properties" USING btree ("monthly_rent_omr");
CREATE INDEX "properties_area_sqm_index" ON "properties" USING btree ("area_sqm");
CREATE INDEX "properties_governorate_id_index" ON "properties" USING btree ("governorate_id");
CREATE INDEX "properties_wilayat_id_index" ON "properties" USING btree ("wilayat_id");
CREATE INDEX "properties_first_discovered_at_index" ON "properties" USING btree ("first_discovered_at");
CREATE INDEX "properties_advertiser_phone_index" ON "properties" USING btree ("advertiser_phone");
CREATE INDEX "property_evidence_property_id_key_index" ON "property_evidence" USING btree ("property_id","key");
CREATE INDEX "property_history_property_id_created_at_index" ON "property_history" USING btree ("property_id","created_at");
CREATE INDEX "property_inspections_property_id_index" ON "property_inspections" USING btree ("property_id");
CREATE INDEX "property_price_history_property_id_observed_at_index" ON "property_price_history" USING btree ("property_id","observed_at");
CREATE INDEX "property_scores_project_id_bucket_score_index" ON "property_scores" USING btree ("project_id","bucket","score");
CREATE INDEX "property_source_records_property_id_index" ON "property_source_records" USING btree ("property_id");
CREATE INDEX "property_source_records_processing_status_index" ON "property_source_records" USING btree ("processing_status");
CREATE UNIQUE INDEX "psr_source_listing" ON "property_source_records" USING btree ("source_id","listing_id") WHERE listing_id is not null;
CREATE INDEX "property_verifications_property_id_index" ON "property_verifications" USING btree ("property_id");
CREATE INDEX "search_query_history_execution_id_status_index" ON "search_query_history" USING btree ("execution_id","status");
CREATE INDEX "search_query_history_executed_at_index" ON "search_query_history" USING btree ("executed_at");
CREATE INDEX "sessions_user_id_index" ON "sessions" USING btree ("user_id");
CREATE INDEX "source_discovery_history_created_at_index" ON "source_discovery_history" USING btree ("created_at");
CREATE INDEX "source_discovery_history_candidate_key_index" ON "source_discovery_history" USING btree ("candidate_key");
CREATE INDEX "source_registry_status_index" ON "source_registry" USING btree ("status");
CREATE INDEX "source_registry_domain_index" ON "source_registry" USING btree ("domain");
CREATE INDEX "source_validation_results_source_id_created_at_index" ON "source_validation_results" USING btree ("source_id","created_at");
CREATE UNIQUE INDEX "one_active_strategy" ON "strategy_versions" USING btree ("is_active") WHERE is_active;
CREATE INDEX "user_feedback_project_id_kind_index" ON "user_feedback" USING btree ("project_id","kind");
CREATE INDEX "wilayats_governorate_id_index" ON "wilayats" USING btree ("governorate_id");
CREATE UNIQUE INDEX "one_running_workflow" ON "workflow_runs" USING btree ("workflow") WHERE status = 'running';
CREATE INDEX "workflow_runs_workflow_started_at_index" ON "workflow_runs" USING btree ("workflow","started_at");