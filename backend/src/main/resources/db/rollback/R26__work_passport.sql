-- Manual Rollback Guide for V26__work_passport.sql
-- Execute ONLY during pre-production maintenance with FEATURE_WORK_PASSPORT=false.

DROP TABLE IF EXISTS worker_passport_snapshots;
DROP TRIGGER IF EXISTS touch_worker_passport_settings ON worker_passport_settings;
DROP TABLE IF EXISTS worker_passport_settings;
DROP TABLE IF EXISTS passport_badge_rules;
DELETE FROM flyway_schema_history WHERE version = '26';
