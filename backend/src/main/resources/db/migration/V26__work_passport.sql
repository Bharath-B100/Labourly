-- Phase 3: Work Passport (Verified Work History, Tiers, Privacy Controls & Public QR Certificate)
-- Preserves V1-V25 invariants. Financial partner exports stay behind FEATURE_FINANCIAL_EXPORT (default OFF).
-- TODO(LEGAL): Review DPDP Act consent, masked customer privacy defaults, and partner data-sharing
-- agreements (ESIC/BOCW/NBFC) before enabling FEATURE_FINANCIAL_EXPORT in production.
-- Rollback guide: backend/src/main/resources/db/rollback/R26__work_passport.sql

CREATE TABLE passport_badge_rules (
  tier varchar(16) PRIMARY KEY CHECK (tier IN ('STARTER', 'BRONZE', 'SILVER', 'GOLD')),
  rank_order int NOT NULL UNIQUE CHECK (rank_order >= 0),
  min_verified_days int NOT NULL CHECK (min_verified_days >= 0),
  min_completion_rate_bps int NOT NULL CHECK (min_completion_rate_bps BETWEEN 0 AND 10000),
  min_repeat_customers int NOT NULL CHECK (min_repeat_customers >= 0),
  min_avg_rating numeric(3, 2) NOT NULL CHECK (min_avg_rating BETWEEN 0 AND 5),
  requires_kyc_approved boolean NOT NULL DEFAULT false,
  description varchar(240) NOT NULL
);

INSERT INTO passport_badge_rules (
  tier, rank_order, min_verified_days, min_completion_rate_bps, min_repeat_customers, min_avg_rating, requires_kyc_approved, description
) VALUES
  ('STARTER', 0, 0, 0, 0, 0.00, false, 'New verified phone account building first completed jobs'),
  ('BRONZE', 1, 5, 9000, 0, 0.00, false, '5+ verified work days with >= 90% completion rate'),
  ('SILVER', 2, 25, 9000, 2, 4.30, false, '25+ verified days, >= 2 repeat customers, >= 4.3 rating & >= 90% completion'),
  ('GOLD', 3, 75, 9200, 5, 4.60, true, '75+ verified days, >= 5 repeat customers, >= 4.6 rating, >= 92% completion & Approved ID KYC');

CREATE TABLE worker_passport_settings (
  worker_id uuid PRIMARY KEY REFERENCES worker_profiles(user_id) ON DELETE CASCADE,
  public_slug varchar(80) NOT NULL UNIQUE,
  share_enabled boolean NOT NULL DEFAULT false,
  show_earnings boolean NOT NULL DEFAULT false,
  show_ratings boolean NOT NULL DEFAULT true,
  show_district boolean NOT NULL DEFAULT true,
  financial_export_consent boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER touch_worker_passport_settings
  BEFORE UPDATE ON worker_passport_settings
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- System-owned deterministic summary computed strictly from verified platform records.
CREATE TABLE worker_passport_snapshots (
  worker_id uuid PRIMARY KEY REFERENCES worker_profiles(user_id) ON DELETE CASCADE,
  tier varchar(16) NOT NULL DEFAULT 'STARTER' REFERENCES passport_badge_rules(tier),
  tier_rank int NOT NULL DEFAULT 0,
  verified_days int NOT NULL DEFAULT 0 CHECK (verified_days >= 0),
  completed_bookings int NOT NULL DEFAULT 0 CHECK (completed_bookings >= 0),
  cancelled_by_worker_count int NOT NULL DEFAULT 0 CHECK (cancelled_by_worker_count >= 0),
  repeat_customer_count int NOT NULL DEFAULT 0 CHECK (repeat_customer_count >= 0),
  on_time_start_rate_bps int NOT NULL DEFAULT 0 CHECK (on_time_start_rate_bps BETWEEN 0 AND 10000),
  completion_rate_bps int NOT NULL DEFAULT 0 CHECK (completion_rate_bps BETWEEN 0 AND 10000),
  verified_earnings_paise bigint NOT NULL DEFAULT 0 CHECK (verified_earnings_paise >= 0),
  avg_rating numeric(3, 2),
  review_count int NOT NULL DEFAULT 0 CHECK (review_count >= 0),
  kyc_approved boolean NOT NULL DEFAULT false,
  computed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX wps_tier_rank_idx ON worker_passport_snapshots(tier_rank DESC, verified_days DESC);
