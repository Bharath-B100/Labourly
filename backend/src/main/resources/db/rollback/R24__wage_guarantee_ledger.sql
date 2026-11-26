-- Manual Rollback Guide for V24__wage_guarantee_ledger.sql
-- Execute ONLY on pre-production/maintenance window after pg_dump backup and when FEATURE_WAGE_GUARANTEE=false.
-- Note: Flyway does not execute files under db/rollback/.

DROP TABLE IF EXISTS reconciliation_mismatches;
DROP TABLE IF EXISTS reconciliation_runs;
DROP TABLE IF EXISTS admin_payment_audit_logs;
DROP TABLE IF EXISTS gateway_webhook_events;
DROP TABLE IF EXISTS payout_transfers;
DROP TABLE IF EXISTS payments;
DROP TRIGGER IF EXISTS ledger_entries_balanced_tx ON ledger_entries;
DROP FUNCTION IF EXISTS check_ledger_tx_balanced();
DROP TRIGGER IF EXISTS ledger_entries_immutable ON ledger_entries;
DROP TRIGGER IF EXISTS ledger_transactions_immutable ON ledger_transactions;
DROP FUNCTION IF EXISTS forbid_ledger_mutation();
DROP TABLE IF EXISTS ledger_entries;
DROP TABLE IF EXISTS ledger_transactions;
DROP TABLE IF EXISTS ledger_accounts;
DROP TRIGGER IF EXISTS guard_booking_payment_contract_transition ON booking_payment_contracts;
DROP FUNCTION IF EXISTS guard_payment_contract_state();
DROP TABLE IF EXISTS booking_payment_contracts;
DROP TABLE IF EXISTS worker_payout_accounts;
DROP TABLE IF EXISTS cancellation_policies;
DROP TABLE IF EXISTS platform_fee_policies;
DELETE FROM flyway_schema_history WHERE version = '24';
