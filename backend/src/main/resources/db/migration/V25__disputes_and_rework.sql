-- Phase 2: Disputes & Rework Guarantee
-- Preserves V1-V24 invariants. Money stored strictly as BIGINT paise.
-- Rollback guide: backend/src/main/resources/db/rollback/R25__disputes_and_rework.sql

ALTER TABLE media_assets DROP CONSTRAINT IF EXISTS media_assets_entity_type_check;
ALTER TABLE media_assets ADD CONSTRAINT media_assets_entity_type_check
  CHECK (entity_type IN (
    'REQUIREMENT',
    'WORKER_PORTFOLIO',
    'PROFILE_AVATAR',
    'VOICE_NOTE',
    'KYC_DOCUMENT',
    'DISPUTE_EVIDENCE'
  ));

-- Extend V24 contract transition trigger so REWORK_AGREED can safely return a DISPUTED
-- unreleased contract back to HELD while preserving all illegal-transition guards.
CREATE OR REPLACE FUNCTION guard_payment_contract_state() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.state <> OLD.state AND NOT (
    (OLD.state = 'PENDING' AND NEW.state IN ('HELD', 'FAILED', 'REFUNDED')) OR
    (OLD.state = 'HELD' AND NEW.state IN ('PARTIALLY_RELEASED', 'RELEASED', 'DISPUTED', 'REFUNDED')) OR
    (OLD.state = 'PARTIALLY_RELEASED' AND NEW.state IN ('PARTIALLY_RELEASED', 'RELEASED', 'DISPUTED', 'REFUNDED')) OR
    (OLD.state = 'DISPUTED' AND NEW.state IN ('HELD', 'PARTIALLY_RELEASED', 'RELEASED', 'REFUNDED'))
  ) THEN
    RAISE EXCEPTION 'Illegal payment contract state transition: % -> %', OLD.state, NEW.state
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TABLE dispute_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_code varchar(40) NOT NULL UNIQUE,
  post_completion_window_days int NOT NULL DEFAULT 7 CHECK (post_completion_window_days BETWEEN 1 AND 90),
  worker_respond_sla_hours int NOT NULL DEFAULT 24 CHECK (worker_respond_sla_hours BETWEEN 1 AND 168),
  admin_resolve_sla_hours int NOT NULL DEFAULT 48 CHECK (admin_resolve_sla_hours BETWEEN 1 AND 336),
  abuse_window_days int NOT NULL DEFAULT 90 CHECK (abuse_window_days BETWEEN 7 AND 365),
  abuse_max_disputes int NOT NULL DEFAULT 5 CHECK (abuse_max_disputes BETWEEN 1 AND 50),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO dispute_policies (
  policy_code, post_completion_window_days, worker_respond_sla_hours, admin_resolve_sla_hours, abuse_window_days, abuse_max_disputes, active
) VALUES (
  'DEFAULT_DISPUTE_POLICY', 7, 24, 48, 90, 5, true
);

CREATE TABLE booking_disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL UNIQUE REFERENCES bookings(id),
  contract_id uuid REFERENCES booking_payment_contracts(id),
  opened_by uuid NOT NULL REFERENCES users(id),
  respondent_id uuid NOT NULL REFERENCES users(id),
  reason_code varchar(32) NOT NULL
    CHECK (reason_code IN ('INCOMPLETE_WORK', 'QUALITY_ISSUE', 'NO_SHOW', 'DAMAGE', 'OVERCHARGE', 'OTHER')),
  description varchar(2000) NOT NULL CHECK (length(trim(description)) >= 10),
  status varchar(24) NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN', 'WORKER_RESPONDED', 'UNDER_REVIEW', 'RESOLVED')),
  worker_response_note varchar(2000),
  rework_offered boolean NOT NULL DEFAULT false,
  rework_proposed_at timestamptz,
  resolution_type varchar(24)
    CHECK (resolution_type IN ('FULL_RELEASE', 'PARTIAL_SPLIT', 'FULL_REFUND', 'REWORK_AGREED')),
  resolution_note varchar(1000),
  worker_release_paise bigint NOT NULL DEFAULT 0 CHECK (worker_release_paise >= 0),
  customer_refund_paise bigint NOT NULL DEFAULT 0 CHECK (customer_refund_paise >= 0),
  sla_respond_by timestamptz NOT NULL,
  sla_resolve_by timestamptz NOT NULL,
  sla_breached_notified_at timestamptz,
  resolved_by uuid REFERENCES users(id),
  resolved_at timestamptz,
  version bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX booking_disputes_status_idx ON booking_disputes(status, created_at DESC);
CREATE INDEX booking_disputes_opener_idx ON booking_disputes(opened_by, created_at DESC);
CREATE INDEX booking_disputes_respondent_idx ON booking_disputes(respondent_id, created_at DESC);

CREATE TRIGGER touch_booking_disputes
  BEFORE UPDATE ON booking_disputes
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE FUNCTION guard_dispute_state_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status <> OLD.status AND NOT (
    (OLD.status = 'OPEN' AND NEW.status IN ('WORKER_RESPONDED', 'UNDER_REVIEW', 'RESOLVED')) OR
    (OLD.status = 'WORKER_RESPONDED' AND NEW.status IN ('UNDER_REVIEW', 'RESOLVED')) OR
    (OLD.status = 'UNDER_REVIEW' AND NEW.status = 'RESOLVED')
  ) THEN
    RAISE EXCEPTION 'Illegal dispute status transition: % -> %', OLD.status, NEW.status
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER guard_booking_disputes_status
  BEFORE UPDATE ON booking_disputes
  FOR EACH ROW EXECUTE FUNCTION guard_dispute_state_transition();

CREATE TABLE dispute_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id uuid NOT NULL REFERENCES booking_disputes(id) ON DELETE CASCADE,
  submitted_by uuid NOT NULL REFERENCES users(id),
  media_id uuid REFERENCES media_assets(id),
  note varchar(500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX dispute_evidence_dispute_idx ON dispute_evidence(dispute_id, created_at ASC);

CREATE TABLE user_abuse_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  dispute_id uuid REFERENCES booking_disputes(id) ON DELETE SET NULL,
  flag_type varchar(32) NOT NULL
    CHECK (flag_type IN ('FREQUENT_DISPUTES', 'FRIVOLOUS_CLAIM', 'NON_RESPONSE', 'MANUAL_REVIEW', 'DISPUTE_BLOCK')),
  note varchar(500) NOT NULL,
  active boolean NOT NULL DEFAULT true,
  flagged_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX user_abuse_flags_user_idx ON user_abuse_flags(user_id, active, created_at DESC);
