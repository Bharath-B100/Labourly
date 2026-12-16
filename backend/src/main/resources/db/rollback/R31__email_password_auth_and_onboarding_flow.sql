-- Rollback guide for V31 (run BEFORE deploying code that expects V30 schema).
DROP INDEX IF EXISTS users_email_lower_uq;

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_auth_provider_check,
  DROP COLUMN IF EXISTS auth_provider,
  DROP COLUMN IF EXISTS password_hash,
  DROP COLUMN IF EXISTS email;
