-- Phase 5 condition + Phase 6 migration
-- V29: PENDING_REFUND state, gateway refund retry queue, reconciliation REFUND mismatch tracking,
-- and Voice/WhatsApp user preferences & delivery logs.
-- Strictly additive; existing V1-V28 tables/triggers remain compatible.
-- Rollback guide: backend/src/main/resources/db/rollback/R29__pending_refund_and_voice_whatsapp_prefs.sql

-- 1. Extend booking_payment_contracts to allow PENDING_REFUND transitional state.
DO $$
DECLARE c_name text;
BEGIN
  SELECT con.conname INTO c_name
  FROM pg_constraint con
  WHERE con.conrelid = 'booking_payment_contracts'::regclass
    AND con.contype = 'c'
    AND pg_get_constraintdef(con.oid) LIKE '%PENDING%';
  IF c_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE booking_payment_contracts DROP CONSTRAINT %I', c_name);
  END IF;
END $$;

ALTER TABLE booking_payment_contracts
  ADD CONSTRAINT bpc_state_check
  CHECK (state IN (
    'PENDING', 'HELD', 'PARTIALLY_RELEASED', 'RELEASED',
    'DISPUTED', 'REFUNDED', 'PENDING_REFUND', 'FAILED'
  ));

DROP TRIGGER IF EXISTS guard_booking_payment_contract_transition ON booking_payment_contracts;
DROP FUNCTION IF EXISTS guard_payment_contract_state();

CREATE FUNCTION guard_payment_contract_state() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.state <> OLD.state AND NOT (
    (OLD.state = 'PENDING'            AND NEW.state IN ('HELD','FAILED','REFUNDED','PENDING_REFUND')) OR
    (OLD.state = 'HELD'               AND NEW.state IN ('PARTIALLY_RELEASED','RELEASED','DISPUTED','REFUNDED','PENDING_REFUND')) OR
    (OLD.state = 'PARTIALLY_RELEASED' AND NEW.state IN ('PARTIALLY_RELEASED','RELEASED','DISPUTED','REFUNDED','PENDING_REFUND')) OR
    (OLD.state = 'DISPUTED'           AND NEW.state IN ('HELD','PARTIALLY_RELEASED','RELEASED','REFUNDED','PENDING_REFUND')) OR
    (OLD.state = 'PENDING_REFUND'     AND NEW.state IN ('REFUNDED','PARTIALLY_RELEASED','HELD','PENDING_REFUND'))
  ) THEN
    RAISE EXCEPTION 'Illegal payment contract state transition: % -> %', OLD.state, NEW.state
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER guard_booking_payment_contract_transition
  BEFORE UPDATE ON booking_payment_contracts
  FOR EACH ROW EXECUTE FUNCTION guard_payment_contract_state();

-- 2. Allow REFUND mismatches in reconciliation_mismatches.
DO $$
DECLARE c_name text;
BEGIN
  SELECT con.conname INTO c_name
  FROM pg_constraint con
  WHERE con.conrelid = 'reconciliation_mismatches'::regclass
    AND con.contype = 'c'
    AND pg_get_constraintdef(con.oid) LIKE '%PAYMENT%';
  IF c_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE reconciliation_mismatches DROP CONSTRAINT %I', c_name);
  END IF;
END $$;

ALTER TABLE reconciliation_mismatches
  ADD CONSTRAINT rm_entity_type_check
  CHECK (entity_type IN ('PAYMENT', 'TRANSFER', 'CONTRACT', 'REFUND'));

-- 3. Refund retry queue — tracks gateway refund calls that failed transiently and need reconciliation retry.
CREATE TABLE IF NOT EXISTS gateway_refund_attempts (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id             uuid NOT NULL REFERENCES bookings(id),
  contract_id            uuid NOT NULL REFERENCES booking_payment_contracts(id),
  provider_payment_id    varchar(120),
  amount_paise           bigint NOT NULL CHECK (amount_paise > 0),
  idempotency_key        varchar(160) NOT NULL UNIQUE,
  target_contract_state  varchar(24) NOT NULL DEFAULT 'REFUNDED'
    CHECK (target_contract_state IN ('REFUNDED', 'PARTIALLY_RELEASED', 'HELD')),
  status                 varchar(24) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED_TERMINAL')),
  provider_refund_id     varchar(120),
  error_detail           text,
  attempt_count          int NOT NULL DEFAULT 0,
  next_retry_at          timestamptz NOT NULL DEFAULT now(),
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS gra_pending_idx
  ON gateway_refund_attempts(status, next_retry_at)
  WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS gra_booking_idx ON gateway_refund_attempts(booking_id);

CREATE TRIGGER touch_gateway_refund_attempts
  BEFORE UPDATE ON gateway_refund_attempts
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- 4. Phase 6 — User communication preferences (WhatsApp opt-in + preferred language).
--    Feature-flagged behind FEATURE_WHATSAPP=false default.
CREATE TABLE IF NOT EXISTS user_communication_preferences (
  user_id              uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  whatsapp_opt_in      boolean NOT NULL DEFAULT false,
  preferred_language   varchar(8) NOT NULL DEFAULT 'ta'
    CHECK (preferred_language IN ('ta','en','kn','hi')),
  opt_in_updated_at    timestamptz NOT NULL DEFAULT now()
);

-- 5. WhatsApp delivery audit log — append-only; never stores raw phone numbers, OTPs, or message bodies.
CREATE TABLE IF NOT EXISTS whatsapp_delivery_logs (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES users(id),
  template_code    varchar(80) NOT NULL,
  reference_id     uuid,
  status           varchar(24) NOT NULL DEFAULT 'SENT'
    CHECK (status IN ('SENT','DELIVERED','READ','FAILED','SKIPPED')),
  provider_msg_id  varchar(160),
  error_detail     varchar(500),
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wdl_user_idx ON whatsapp_delivery_logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS wdl_ref_idx  ON whatsapp_delivery_logs(reference_id) WHERE reference_id IS NOT NULL;
