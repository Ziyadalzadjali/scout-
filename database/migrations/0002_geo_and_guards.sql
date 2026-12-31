-- Geography columns are generated from lat/lng, so they can never drift from what the UI shows.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['wilayats','geographic_areas','properties','points_of_interest','competitors'] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN geog geography(Point,4326) GENERATED ALWAYS AS (CASE WHEN lat IS NULL OR lng IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography END) STORED', t);
    EXECUTE format('CREATE INDEX %I ON %I USING gist (geog)', t || '_geog_idx', t);
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK ((lat IS NULL) = (lng IS NULL) AND (lat IS NULL OR (lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180)))', t, t || '_coords_ck');
  END LOOP;
END $$;
CREATE INDEX properties_title_trgm ON properties USING gin (title gin_trgm_ops);

ALTER TABLE properties ADD CONSTRAINT properties_rent_ck CHECK (monthly_rent_omr IS NULL OR monthly_rent_omr > 0);
ALTER TABLE properties ADD CONSTRAINT properties_area_ck CHECK (area_sqm IS NULL OR area_sqm > 0);
-- Rent may only be stated as monthly when the advert's payment period is known.
ALTER TABLE properties ADD CONSTRAINT properties_period_ck CHECK (monthly_rent_omr IS NULL OR payment_period IS NOT NULL);
ALTER TABLE properties ADD CONSTRAINT properties_accuracy_ck CHECK (coord_accuracy IN ('exact','street','neighborhood','wilayat','none'));
ALTER TABLE property_scores ADD CONSTRAINT property_scores_range_ck CHECK (0 <= score_low AND score_low <= score AND score <= score_high AND score_high <= 100);
ALTER TABLE project_settings ADD CONSTRAINT project_settings_budget_ck CHECK (rent_budget_omr > 0 AND negotiation_ceiling_omr >= rent_budget_omr AND min_area_sqm > 0 AND min_area_sqm <= target_area_sqm AND target_area_sqm <= max_area_sqm);
ALTER TABLE project_scoring_weights ADD CONSTRAINT project_scoring_weights_ck CHECK (weight BETWEEN 0 AND 100);
ALTER TABLE source_registry ADD CONSTRAINT source_registry_status_ck CHECK (status IN ('discovered','pending_validation','testing','active','experimental','restricted','authentication_required','subscription_required','temporarily_unavailable','disabled','archived'));
ALTER TABLE source_registry ADD CONSTRAINT source_registry_method_ck CHECK (collection_method IN ('none','search_api','public_html','feed','official_api','manual'));
ALTER TABLE property_match_candidates ADD CONSTRAINT property_match_order_ck CHECK (property_a_id < property_b_id);
