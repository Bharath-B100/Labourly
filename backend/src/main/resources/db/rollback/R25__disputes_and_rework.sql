-- Manual Rollback Guide for V25__disputes_and_rework.sql
-- Execute ONLY in a pre-production maintenance window after backup and with FEATURE_DISPUTES=false.

DROP TABLE IF EXISTS user_abuse_flags;
DROP TABLE IF EXISTS dispute_evidence;
DROP TRIGGER IF EXISTS guard_booking_disputes_status ON booking_disputes;
DROP FUNCTION IF EXISTS guard_dispute_state_transition();
DROP TRIGGER IF EXISTS touch_booking_disputes ON booking_disputes;
DROP TABLE IF EXISTS booking_disputes;
DROP TABLE IF EXISTS dispute_policies;

CREATE OR REPLACE FUNCTION guard_payment_contract_state() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.state <> OLD.state AND NOT (
    (OLD.state = 'PENDING' AND NEW.state IN ('HELD', 'FAILED', 'REFUNDED')) OR
    (OLD.state = 'HELD' AND NEW.state IN ('PARTIALLY_RELEASED', 'RELEASED', 'DISPUTED', 'REFUNDED')) OR
    (OLD.state = 'PARTIALLY_RELEASED' AND NEW.state IN ('PARTIALLY_RELEASED', 'RELEASED', 'DISPUTED', 'REFUNDED')) OR
    (OLD.state = 'DISPUTED' AND NEW.state IN ('PARTIALLY_RELEASED', 'RELEASED', 'REFUNDED'))
  ) THEN
    RAISE EXCEPTION 'Illegal payment contract state transition: % -> %', OLD.state, NEW.state
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

ALTER TABLE media_assets DROP CONSTRAINT IF EXISTS media_assets_entity_type_check;
ALTER TABLE media_assets ADD CONSTRAINT media_assets_entity_type_check
  CHECK (entity_type IN ('REQUIREMENT', 'WORKER_PORTFOLIO', 'PROFILE_AVATAR', 'VOICE_NOTE', 'KYC_DOCUMENT'));

DELETE FROM flyway_schema_history WHERE version = '25';
