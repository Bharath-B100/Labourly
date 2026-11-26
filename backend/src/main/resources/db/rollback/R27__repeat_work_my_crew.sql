-- Manual Rollback Guide for V27__repeat_work_my_crew.sql
-- Execute ONLY in a pre-production maintenance window with FEATURE_MY_CREW=false.

DROP INDEX IF EXISTS bookings_completed_ends_idx;
DROP INDEX IF EXISTS rehire_nudges_customer_idx;
DROP TABLE IF EXISTS rehire_nudges;
DROP TRIGGER IF EXISTS touch_customer_nudge_preferences ON customer_nudge_preferences;
DROP TABLE IF EXISTS customer_nudge_preferences;
DELETE FROM flyway_schema_history WHERE version = '27';
