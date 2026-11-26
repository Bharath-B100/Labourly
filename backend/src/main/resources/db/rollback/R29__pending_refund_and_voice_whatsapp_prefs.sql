-- Rollback guide for V29 (run BEFORE deploying code lacking V29 tables/states).
-- WARNING: Ensure zero booking_payment_contracts remain in PENDING_REFUND and zero REFUND mismatches exist.

ALTER TABLE reconciliation_mismatches DROP CONSTRAINT IF EXISTS rm_entity_type_check;
ALTER TABLE reconciliation_mismatches
  ADD CONSTRAINT rm_entity_type_check
  CHECK (entity_type IN ('PAYMENT', 'TRANSFER', 'CONTRACT'));

ALTER TABLE booking_payment_contracts DROP CONSTRAINT IF EXISTS bpc_state_check;
ALTER TABLE booking_payment_contracts
  ADD CONSTRAINT bpc_state_check
  CHECK (state IN ('PENDING','HELD','PARTIALLY_RELEASED','RELEASED','DISPUTED','REFUNDED','FAILED'));

DROP TRIGGER IF EXISTS guard_booking_payment_contract_transition ON booking_payment_contracts;
DROP FUNCTION IF EXISTS guard_payment_contract_state();

CREATE FUNCTION guard_payment_contract_state() RETURNS trigger LANGUAGE plpgsql AS $$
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

CREATE TRIGGER guard_booking_payment_contract_transition
  BEFORE UPDATE ON booking_payment_contracts
  FOR EACH ROW EXECUTE FUNCTION guard_payment_contract_state();

DROP TABLE IF EXISTS whatsapp_delivery_logs;
DROP TABLE IF EXISTS user_communication_preferences;
DROP TABLE IF EXISTS gateway_refund_attempts;
