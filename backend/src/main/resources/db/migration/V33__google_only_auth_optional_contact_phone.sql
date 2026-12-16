-- Google subject is the only sign-in/account identity. Preserve legacy phone
-- values as optional contact details, then clear the former phone identity.
UPDATE users
SET contact_phone = phone
WHERE phone IS NOT NULL
  AND contact_phone IS NULL;

UPDATE users
SET phone = NULL
WHERE phone IS NOT NULL;

-- Do not require or enforce uniqueness for an unverified contact value.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_phone_key;

-- Retire password credentials from the former email/password sign-in path.
UPDATE users
SET password_hash = NULL
WHERE password_hash IS NOT NULL;
