-- Phase 1: Wage Guarantee (Payment + Escrow-Style Hold/Release + Append-Only Double-Entry Ledger)
-- All monetary quantities stored strictly as integer paise (BIGINT). Never modify V1-V23 migrations.
-- Rollback guide: backend/src/main/resources/db/rollback/R24__wage_guarantee_ledger.sql

CREATE TABLE platform_fee_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_code varchar(40) NOT NULL UNIQUE,
  first_pair_bps int NOT NULL CHECK (first_pair_bps BETWEEN 0 AND 3000),
  repeat_pair_bps int NOT NULL CHECK (repeat_pair_bps BETWEEN 0 AND 3000),
  gst_on_fee_bps int NOT NULL DEFAULT 0 CHECK (gst_on_fee_bps BETWEEN 0 AND 3000),
  fee_mode varchar(24) NOT NULL DEFAULT 'DEDUCT_FROM_GROSS'
    CHECK (fee_mode IN ('DEDUCT_FROM_GROSS', 'ADD_ON_CUSTOMER')),
  auto_release_hours int NOT NULL DEFAULT 24 CHECK (auto_release_hours BETWEEN 1 AND 720),
  checkout_window_minutes int NOT NULL DEFAULT 15 CHECK (checkout_window_minutes BETWEEN 1 AND 1440),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO platform_fee_policies (
  policy_code, first_pair_bps, repeat_pair_bps, gst_on_fee_bps, fee_mode, auto_release_hours, checkout_window_minutes, active
) VALUES (
  'DEFAULT_TN_COIMBATORE', 800, 300, 0, 'DEDUCT_FROM_GROSS', 24, 15, true
);

CREATE TABLE cancellation_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_role varchar(16) NOT NULL CHECK (actor_role IN ('CUSTOMER', 'WORKER', 'SYSTEM')),
  hours_before_start_min int NOT NULL CHECK (hours_before_start_min >= 0),
  unworked_refund_bps int NOT NULL CHECK (unworked_refund_bps BETWEEN 0 AND 10000),
  worker_compensation_bps int NOT NULL CHECK (worker_compensation_bps BETWEEN 0 AND 10000),
  description varchar(240) NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (unworked_refund_bps + worker_compensation_bps <= 10000),
  UNIQUE (actor_role, hours_before_start_min)
);

INSERT INTO cancellation_policies (actor_role, hours_before_start_min, unworked_refund_bps, worker_compensation_bps, description) VALUES
  ('CUSTOMER', 24, 10000, 0, 'Free full refund of unworked days if cancelled 24h+ before start'),
  ('CUSTOMER', 0, 7500, 2500, '75% unworked refund and 25% worker notice compensation if cancelled under 24h'),
  ('WORKER', 0, 10000, 0, '100% customer refund of unworked funds when worker cancels'),
  ('SYSTEM', 0, 10000, 0, '100% automatic customer refund on booking conflict or timeout');

-- Stores only payment-provider linked-account reference + masked display label; zero raw bank/card credentials.
-- TODO(LEGAL): Complete Razorpay Route linked-account KYC agreement before live payouts.
CREATE TABLE worker_payout_accounts (
  worker_id uuid PRIMARY KEY REFERENCES worker_profiles(user_id),
  provider varchar(24) NOT NULL DEFAULT 'RAZORPAY_ROUTE'
    CHECK (provider IN ('RAZORPAY_ROUTE', 'MANUAL_UPI')),
  linked_account_id varchar(120),
  upi_handle_masked varchar(80),
  account_holder_name varchar(120),
  account_status varchar(24) NOT NULL DEFAULT 'PENDING_LINK'
    CHECK (account_status IN ('PENDING_LINK', 'ACTIVE', 'SUSPENDED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER touch_worker_payout_accounts
  BEFORE UPDATE ON worker_payout_accounts
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE booking_payment_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL UNIQUE REFERENCES bookings(id),
  customer_id uuid NOT NULL REFERENCES users(id),
  worker_id uuid NOT NULL REFERENCES users(id),
  pricing_basis varchar(32) NOT NULL CHECK (pricing_basis IN ('FIXED_TOTAL', 'PER_DAY', 'PER_WORKER_PER_DAY')),
  duration_days int NOT NULL CHECK (duration_days > 0),
  worker_count int NOT NULL DEFAULT 1 CHECK (worker_count > 0),
  quoted_unit_paise bigint NOT NULL CHECK (quoted_unit_paise > 0),
  gross_amount_paise bigint NOT NULL CHECK (gross_amount_paise > 0),
  customer_payable_paise bigint NOT NULL CHECK (customer_payable_paise > 0),
  platform_fee_bps int NOT NULL CHECK (platform_fee_bps BETWEEN 0 AND 3000),
  fee_mode varchar(24) NOT NULL DEFAULT 'DEDUCT_FROM_GROSS'
    CHECK (fee_mode IN ('DEDUCT_FROM_GROSS', 'ADD_ON_CUSTOMER')),
  platform_fee_total_paise bigint NOT NULL CHECK (platform_fee_total_paise >= 0),
  net_worker_total_paise bigint NOT NULL CHECK (net_worker_total_paise >= 0),
  funded_paise bigint NOT NULL DEFAULT 0 CHECK (funded_paise >= 0),
  released_gross_paise bigint NOT NULL DEFAULT 0 CHECK (released_gross_paise >= 0),
  released_fee_paise bigint NOT NULL DEFAULT 0 CHECK (released_fee_paise >= 0),
  released_worker_paise bigint NOT NULL DEFAULT 0 CHECK (released_worker_paise >= 0),
  refunded_paise bigint NOT NULL DEFAULT 0 CHECK (refunded_paise >= 0),
  is_repeat_pair boolean NOT NULL DEFAULT false,
  state varchar(24) NOT NULL DEFAULT 'PENDING'
    CHECK (state IN ('PENDING', 'HELD', 'PARTIALLY_RELEASED', 'RELEASED', 'DISPUTED', 'REFUNDED', 'FAILED')),
  payment_due_at timestamptz NOT NULL,
  version bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (released_gross_paise + refunded_paise <= customer_payable_paise),
  CHECK (released_fee_paise + released_worker_paise = released_gross_paise)
);

CREATE INDEX bpc_customer_idx ON booking_payment_contracts(customer_id, created_at DESC);
CREATE INDEX bpc_worker_idx ON booking_payment_contracts(worker_id, created_at DESC);
CREATE INDEX bpc_state_due_idx ON booking_payment_contracts(state, payment_due_at);

CREATE TRIGGER touch_booking_payment_contracts
  BEFORE UPDATE ON booking_payment_contracts
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE FUNCTION guard_payment_contract_state() RETURNS trigger LANGUAGE plpgsql AS $$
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

CREATE TRIGGER guard_booking_payment_contract_transition
  BEFORE UPDATE ON booking_payment_contracts
  FOR EACH ROW EXECUTE FUNCTION guard_payment_contract_state();

-- Double-entry ledger accounts & append-only transactions/entries
CREATE TABLE ledger_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_type varchar(32) NOT NULL
    CHECK (account_type IN (
      'GATEWAY_CLEARING',
      'BOOKING_ESCROW',
      'WORKER_PAYABLE',
      'PLATFORM_FEE',
      'REFUND_CLEARING',
      'CREW_SPLIT_CLEARING'
    )),
  booking_id uuid REFERENCES bookings(id),
  owner_id uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (account_type, booking_id, owner_id)
);

CREATE TABLE ledger_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id),
  contract_id uuid NOT NULL REFERENCES booking_payment_contracts(id),
  idempotency_key varchar(160) NOT NULL UNIQUE,
  tx_type varchar(32) NOT NULL
    CHECK (tx_type IN (
      'PAYMENT_HOLD',
      'DAY_RELEASE',
      'COMPLETION_RELEASE',
      'FEE_CAPTURE',
      'POLICY_REFUND',
      'CONFLICT_AUTO_REFUND',
      'ADMIN_RELEASE',
      'ADMIN_REFUND',
      'DISPUTE_SETTLEMENT'
    )),
  reference_id uuid,
  note varchar(500),
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ledger_tx_booking_idx ON ledger_transactions(booking_id, created_at DESC);

CREATE TABLE ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL REFERENCES ledger_transactions(id),
  booking_id uuid NOT NULL REFERENCES bookings(id),
  account_id uuid NOT NULL REFERENCES ledger_accounts(id),
  entry_type varchar(8) NOT NULL CHECK (entry_type IN ('DEBIT', 'CREDIT')),
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ledger_entries_tx_idx ON ledger_entries(transaction_id);
CREATE INDEX ledger_entries_account_idx ON ledger_entries(account_id, created_at DESC);

CREATE FUNCTION forbid_ledger_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Append-only ledger records cannot be updated or deleted' USING ERRCODE = '23514';
END $$;

CREATE TRIGGER ledger_transactions_immutable
  BEFORE UPDATE OR DELETE ON ledger_transactions
  FOR EACH ROW EXECUTE FUNCTION forbid_ledger_mutation();

CREATE TRIGGER ledger_entries_immutable
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION forbid_ledger_mutation();

CREATE FUNCTION check_ledger_tx_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  credit_sum bigint;
  debit_sum bigint;
  entry_cnt int;
BEGIN
  SELECT
    COALESCE(SUM(CASE WHEN entry_type = 'CREDIT' THEN amount_paise ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN entry_type = 'DEBIT' THEN amount_paise ELSE 0 END), 0),
    COUNT(*)
  INTO credit_sum, debit_sum, entry_cnt
  FROM ledger_entries
  WHERE transaction_id = NEW.transaction_id;

  IF entry_cnt < 2 OR credit_sum <> debit_sum OR credit_sum <= 0 THEN
    RAISE EXCEPTION 'Unbalanced double-entry ledger transaction % (debit=%, credit=%, count=%)',
      NEW.transaction_id, debit_sum, credit_sum, entry_cnt USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER ledger_entries_balanced_tx
  AFTER INSERT ON ledger_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_ledger_tx_balanced();

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id),
  contract_id uuid NOT NULL REFERENCES booking_payment_contracts(id),
  provider varchar(24) NOT NULL DEFAULT 'RAZORPAY',
  provider_order_id varchar(120) UNIQUE,
  provider_payment_id varchar(120) UNIQUE,
  provider_transfer_id varchar(120),
  provider_refund_id varchar(120) UNIQUE,
  idempotency_key varchar(160) NOT NULL UNIQUE,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  status varchar(24) NOT NULL DEFAULT 'CREATED'
    CHECK (status IN ('CREATED', 'CAPTURED', 'FAILED', 'REFUNDED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX payments_booking_idx ON payments(booking_id, created_at DESC);

CREATE TRIGGER touch_payments
  BEFORE UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE payout_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id),
  contract_id uuid NOT NULL REFERENCES booking_payment_contracts(id),
  worker_id uuid NOT NULL REFERENCES users(id),
  attendance_log_id uuid REFERENCES booking_attendance_logs(id),
  provider_transfer_id varchar(120) UNIQUE,
  idempotency_key varchar(160) NOT NULL UNIQUE,
  gross_paise bigint NOT NULL CHECK (gross_paise >= 0),
  fee_paise bigint NOT NULL CHECK (fee_paise >= 0),
  net_worker_paise bigint NOT NULL CHECK (net_worker_paise >= 0),
  trigger_type varchar(32) NOT NULL
    CHECK (trigger_type IN (
      'ATTENDANCE_CONFIRMED',
      'AUTO_RELEASE_24H',
      'BOOKING_COMPLETED',
      'CANCELLATION_COMP',
      'ADMIN_OVERRIDE',
      'DISPUTE_RESOLUTION'
    )),
  status varchar(24) NOT NULL DEFAULT 'RELEASED'
    CHECK (status IN ('PENDING_ROUTE', 'HELD_ON_GATEWAY', 'RELEASED', 'FAILED')),
  hold_until timestamptz,
  released_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (fee_paise + net_worker_paise = gross_paise)
);

CREATE INDEX payout_transfers_worker_idx ON payout_transfers(worker_id, created_at DESC);
CREATE INDEX payout_transfers_booking_idx ON payout_transfers(booking_id, created_at DESC);
CREATE UNIQUE INDEX payout_transfer_unique_attendance
  ON payout_transfers(booking_id, attendance_log_id)
  WHERE attendance_log_id IS NOT NULL AND status <> 'FAILED';

CREATE TRIGGER touch_payout_transfers
  BEFORE UPDATE ON payout_transfers
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE gateway_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider varchar(24) NOT NULL DEFAULT 'RAZORPAY',
  event_id varchar(160) NOT NULL UNIQUE,
  event_type varchar(80) NOT NULL,
  signature_valid boolean NOT NULL,
  payload_sha256 varchar(64) NOT NULL,
  status varchar(24) NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE admin_payment_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES booking_payment_contracts(id),
  admin_id uuid NOT NULL REFERENCES users(id),
  action varchar(24) NOT NULL CHECK (action IN ('HOLD', 'RELEASE', 'REFUND')),
  reason varchar(1000) NOT NULL CHECK (length(trim(reason)) >= 5),
  amount_paise bigint NOT NULL CHECK (amount_paise >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER admin_payment_audit_immutable
  BEFORE UPDATE OR DELETE ON admin_payment_audit_logs
  FOR EACH ROW EXECUTE FUNCTION forbid_ledger_mutation();

CREATE TABLE reconciliation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_by uuid REFERENCES users(id),
  checked_payments int NOT NULL DEFAULT 0,
  checked_transfers int NOT NULL DEFAULT 0,
  mismatch_count int NOT NULL DEFAULT 0,
  status varchar(24) NOT NULL DEFAULT 'COMPLETED'
    CHECK (status IN ('COMPLETED', 'FAILED', 'SKIPPED_UNCONFIGURED')),
  notes varchar(500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE reconciliation_mismatches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES reconciliation_runs(id) ON DELETE CASCADE,
  entity_type varchar(32) NOT NULL CHECK (entity_type IN ('PAYMENT', 'TRANSFER', 'CONTRACT')),
  entity_id uuid NOT NULL,
  expected_paise bigint NOT NULL,
  observed_paise bigint NOT NULL,
  reason varchar(500) NOT NULL,
  resolved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
