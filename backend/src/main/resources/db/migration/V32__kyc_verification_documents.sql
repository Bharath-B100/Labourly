-- Additive V32: Worker KYC verification document uploads + notes

ALTER TABLE worker_verifications
  ADD COLUMN IF NOT EXISTS document_media_id UUID REFERENCES media_assets(id),
  ADD COLUMN IF NOT EXISTS document_note VARCHAR(250);

DO $$
DECLARE
  cname text;
BEGIN
  FOR cname IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'worker_verifications'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%verification_type%'
  LOOP
    EXECUTE format('ALTER TABLE worker_verifications DROP CONSTRAINT %I', cname);
  END LOOP;

  ALTER TABLE worker_verifications
    ADD CONSTRAINT worker_verifications_type_check
    CHECK (verification_type IN (
      'SYNTHETIC_REVIEW',
      'AADHAAR_CARD',
      'DRIVING_LICENSE',
      'VOTER_ID',
      'TRADE_CERTIFICATE',
      'GOVT_ID'
    ));
END $$;
