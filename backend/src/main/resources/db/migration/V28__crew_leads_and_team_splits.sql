-- Phase 5: Crew Leads (Mestri Accounts), Consented Roster Splits, Per-Member Attendance & Ledger Splits
-- Plus additive reschedule-linkage columns preserving V1-V27 immutability triggers.
-- All money in integer paise (BIGINT). Feature-flagged behind FEATURE_CREW_LEAD=false by default.
-- Rollback guide: backend/src/main/resources/db/rollback/R28__crew_leads_and_team_splits.sql

-- 1. Expand roles constraint to include CREW_LEAD (preserving CUSTOMER, WORKER, ADMIN)
DO $$
DECLARE c_name text;
BEGIN
  SELECT con.conname INTO c_name
  FROM pg_constraint con
  WHERE con.conrelid = 'roles'::regclass
    AND con.contype = 'c'
    AND pg_get_constraintdef(con.oid) LIKE '%WORKER%';
  IF c_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE roles DROP CONSTRAINT %I', c_name);
  END IF;
END $$;

ALTER TABLE roles ADD CONSTRAINT roles_code_check
  CHECK (code IN ('CUSTOMER', 'WORKER', 'ADMIN', 'CREW_LEAD'));

INSERT INTO roles(code) VALUES ('CREW_LEAD') ON CONFLICT (code) DO NOTHING;

-- 2. Reschedule cancellation-and-rebook linkage (preserves V7 starts_at/ends_at and bookings schema)
ALTER TABLE booking_reschedule_requests
  ADD COLUMN IF NOT EXISTS resulting_booking_id uuid REFERENCES bookings(id);

CREATE INDEX IF NOT EXISTS booking_reschedule_resulting_idx
  ON booking_reschedule_requests(resulting_booking_id) WHERE resulting_booking_id IS NOT NULL;

-- 3. Extend worker_teams and team_memberships with explicit member consent & default splits
ALTER TABLE worker_teams
  ADD COLUMN IF NOT EXISTS primary_trade_id uuid REFERENCES labour_categories(id),
  ADD COLUMN IF NOT EXISTS city varchar(100),
  ADD COLUMN IF NOT EXISTS district varchar(100),
  ADD COLUMN IF NOT EXISTS state_code varchar(8);

ALTER TABLE team_memberships
  ADD COLUMN IF NOT EXISTS status varchar(16) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('INVITED', 'ACTIVE', 'DECLINED', 'REMOVED')),
  ADD COLUMN IF NOT EXISTS role_label varchar(40) NOT NULL DEFAULT 'HELPER',
  ADD COLUMN IF NOT EXISTS default_split_bps int
    CHECK (default_split_bps IS NULL OR (default_split_bps BETWEEN 1 AND 10000)),
  ADD COLUMN IF NOT EXISTS invited_by uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS responded_at timestamptz;

CREATE INDEX IF NOT EXISTS team_memberships_status_idx
  ON team_memberships(team_id, status);
CREATE INDEX IF NOT EXISTS team_memberships_worker_status_idx
  ON team_memberships(worker_id, status);

-- 4. Crew quotations and transparent per-member percentage splits (10,000 bps = 100%)
ALTER TABLE quotations
  ADD COLUMN IF NOT EXISTS team_id uuid REFERENCES worker_teams(id);

CREATE INDEX IF NOT EXISTS quotations_team_idx
  ON quotations(team_id) WHERE team_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS quotation_member_splits (
  quotation_id uuid NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  worker_id uuid NOT NULL REFERENCES worker_profiles(user_id),
  split_bps int NOT NULL CHECK (split_bps BETWEEN 1 AND 10000),
  role_label varchar(40) NOT NULL DEFAULT 'HELPER',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (quotation_id, worker_id)
);

CREATE INDEX IF NOT EXISTS qms_worker_idx ON quotation_member_splits(worker_id);

-- 5. Extend booking_workers with split metadata (preserves V1/V3 GiST overlap exclusion)
ALTER TABLE booking_workers
  ADD COLUMN IF NOT EXISTS split_bps int NOT NULL DEFAULT 10000
    CHECK (split_bps BETWEEN 1 AND 10000),
  ADD COLUMN IF NOT EXISTS planned_amount_paise bigint
    CHECK (planned_amount_paise IS NULL OR planned_amount_paise >= 0);

-- Update V7 guard_booking() strictly to also assert SUM(split_bps) = 10000 when confirming crew bookings
CREATE OR REPLACE FUNCTION guard_booking() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status <> 'PENDING' THEN
    RAISE EXCEPTION 'Bookings must start pending' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.request_id IS DISTINCT FROM OLD.request_id OR NEW.quotation_id IS DISTINCT FROM OLD.quotation_id OR NEW.starts_at <> OLD.starts_at OR NEW.ends_at <> OLD.ends_at THEN
      RAISE EXCEPTION 'Booking identity and time are immutable; cancel and rebook' USING ERRCODE = '23514';
    END IF;
    IF NEW.status <> OLD.status AND NOT (
      (OLD.status = 'PENDING' AND NEW.status IN ('CONFIRMED','CANCELLED')) OR
      (OLD.status = 'CONFIRMED' AND NEW.status IN ('IN_PROGRESS','CANCELLED')) OR
      (OLD.status = 'IN_PROGRESS' AND NEW.status = 'COMPLETED')) THEN
      RAISE EXCEPTION 'Invalid booking state transition' USING ERRCODE = '23514';
    END IF;
    IF NEW.status = 'CONFIRMED' AND OLD.status = 'PENDING' THEN
      IF NEW.request_id IS NOT NULL THEN
        PERFORM 1 FROM booking_requests WHERE id = NEW.request_id AND status = 'ACCEPTED' FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Request must be accepted' USING ERRCODE = '23514'; END IF;
      ELSIF NEW.quotation_id IS NOT NULL THEN
        PERFORM 1 FROM quotations WHERE id = NEW.quotation_id AND status = 'ACCEPTED' FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Quotation must be accepted' USING ERRCODE = '23514'; END IF;
        IF EXISTS (SELECT 1 FROM quotations WHERE id = NEW.quotation_id AND team_id IS NOT NULL) THEN
          IF (SELECT COALESCE(SUM(split_bps), 0) FROM booking_workers WHERE booking_id = NEW.id) <> 10000 THEN
            RAISE EXCEPTION 'Crew booking worker splits must sum to 10000 bps' USING ERRCODE = '23514';
          END IF;
        END IF;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM booking_workers WHERE booking_id = NEW.id) THEN
        RAISE EXCEPTION 'Assign workers before confirming' USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- Update V7 guard_booking_worker() exclusively when quotations.team_id IS NOT NULL to require
-- consented ACTIVE team membership and explicit split definition; non-team behavior unchanged.
CREATE OR REPLACE FUNCTION guard_booking_worker() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b bookings%ROWTYPE; r booking_requests%ROWTYPE; q quotations%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT * INTO b FROM bookings WHERE id = OLD.booking_id FOR UPDATE;
    IF b.status <> 'PENDING' THEN RAISE EXCEPTION 'Assigned roster is immutable' USING ERRCODE = '23514'; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.booking_id <> OLD.booking_id OR NEW.worker_id <> OLD.worker_id) THEN
    RAISE EXCEPTION 'Assignment identity is immutable' USING ERRCODE = '23514';
  END IF;
  SELECT * INTO b FROM bookings WHERE id = NEW.booking_id FOR UPDATE;
  IF TG_OP = 'INSERT' THEN
    IF b.status <> 'PENDING' THEN RAISE EXCEPTION 'Assign only while pending' USING ERRCODE = '23514'; END IF;
    IF b.request_id IS NOT NULL THEN
      SELECT * INTO r FROM booking_requests WHERE id = b.request_id;
      IF (r.worker_id IS NOT NULL AND r.worker_id <> NEW.worker_id) OR
         (r.team_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM team_memberships WHERE team_id = r.team_id AND worker_id = NEW.worker_id)) THEN
        RAISE EXCEPTION 'Worker does not match booking request' USING ERRCODE = '23514';
      END IF;
    ELSIF b.quotation_id IS NOT NULL THEN
      SELECT * INTO q FROM quotations WHERE id = b.quotation_id;
      IF q.team_id IS NULL THEN
        IF q.worker_id <> NEW.worker_id THEN
          RAISE EXCEPTION 'Worker does not match quotation' USING ERRCODE = '23514';
        END IF;
      ELSE
        IF NOT EXISTS (
          SELECT 1 FROM team_memberships tm
          WHERE tm.team_id = q.team_id AND tm.worker_id = NEW.worker_id AND tm.status = 'ACTIVE'
        ) OR NOT EXISTS (
          SELECT 1 FROM quotation_member_splits qms
          WHERE qms.quotation_id = q.id AND qms.worker_id = NEW.worker_id
        ) THEN
          RAISE EXCEPTION 'Worker is not an active consented member of quoted crew team' USING ERRCODE = '23514';
        END IF;
      END IF;
    END IF;
  END IF;
  NEW.starts_at = b.starts_at; NEW.ends_at = b.ends_at;
  NEW.reserved = b.status IN ('CONFIRMED','IN_PROGRESS','COMPLETED');
  RETURN NEW;
END $$;

-- 6. Per-worker daily attendance inside crew bookings (backfill existing single-worker logs cleanly)
ALTER TABLE booking_attendance_logs
  ADD COLUMN IF NOT EXISTS worker_id uuid REFERENCES worker_profiles(user_id);

UPDATE booking_attendance_logs a
SET worker_id = q.worker_id
FROM bookings b
JOIN quotations q ON q.id = b.quotation_id
WHERE a.booking_id = b.id AND a.worker_id IS NULL;

UPDATE booking_attendance_logs a
SET worker_id = bw.worker_id
FROM booking_workers bw
WHERE a.booking_id = bw.booking_id AND a.worker_id IS NULL;

ALTER TABLE booking_attendance_logs
  ALTER COLUMN worker_id SET NOT NULL;

DO $$
DECLARE c_name text;
BEGIN
  SELECT con.conname INTO c_name
  FROM pg_constraint con
  WHERE con.conrelid = 'booking_attendance_logs'::regclass
    AND con.contype = 'u'
    AND array_length(con.conkey, 1) = 2;
  IF c_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE booking_attendance_logs DROP CONSTRAINT %I', c_name);
  END IF;
END $$;

ALTER TABLE booking_attendance_logs
  DROP CONSTRAINT IF EXISTS booking_attendance_logs_booking_id_work_date_key;

ALTER TABLE booking_attendance_logs
  ADD CONSTRAINT booking_attendance_unique_booking_date_worker UNIQUE (booking_id, work_date, worker_id);

CREATE INDEX IF NOT EXISTS booking_attendance_worker_idx
  ON booking_attendance_logs(worker_id, work_date DESC);

-- 7. Crew Payment Contract reference + append-only transparent per-worker split ledger breakdown
ALTER TABLE booking_payment_contracts
  ADD COLUMN IF NOT EXISTS team_id uuid REFERENCES worker_teams(id);

CREATE TABLE IF NOT EXISTS crew_ledger_splits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id),
  contract_id uuid NOT NULL REFERENCES booking_payment_contracts(id),
  payout_transfer_id uuid NOT NULL REFERENCES payout_transfers(id),
  ledger_transaction_id uuid NOT NULL REFERENCES ledger_transactions(id),
  attendance_log_id uuid REFERENCES booking_attendance_logs(id),
  worker_id uuid NOT NULL REFERENCES worker_profiles(user_id),
  split_bps int NOT NULL CHECK (split_bps BETWEEN 1 AND 10000),
  gross_share_paise bigint NOT NULL CHECK (gross_share_paise >= 0),
  fee_share_paise bigint NOT NULL CHECK (fee_share_paise >= 0),
  net_share_paise bigint NOT NULL CHECK (net_share_paise >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (fee_share_paise + net_share_paise = gross_share_paise),
  UNIQUE (payout_transfer_id, worker_id)
);

CREATE INDEX IF NOT EXISTS cls_worker_idx ON crew_ledger_splits(worker_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cls_booking_idx ON crew_ledger_splits(booking_id, created_at DESC);

CREATE TRIGGER crew_ledger_splits_immutable
  BEFORE UPDATE OR DELETE ON crew_ledger_splits
  FOR EACH ROW EXECUTE FUNCTION forbid_ledger_mutation();
