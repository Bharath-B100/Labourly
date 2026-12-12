-- Email/password authentication and registration phone/email uniqueness support.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email varchar(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash varchar(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_provider varchar(24) NOT NULL DEFAULT 'GOOGLE';

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_auth_provider_check;
ALTER TABLE users ADD CONSTRAINT users_auth_provider_check
  CHECK (auth_provider IN ('GOOGLE', 'EMAIL', 'PHONE_OTP'));

CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_uq
  ON users (lower(email))
  WHERE email IS NOT NULL;
