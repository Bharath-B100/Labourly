-- Rollback guide for V30 (run BEFORE deploying code that expects V29 schema).
DROP TABLE IF EXISTS chat_call_signals;
DROP TABLE IF EXISTS chat_call_sessions;

ALTER TABLE chat_messages
  DROP CONSTRAINT IF EXISTS chat_messages_call_status_check,
  DROP CONSTRAINT IF EXISTS chat_messages_call_type_check,
  DROP CONSTRAINT IF EXISTS chat_messages_media_duration_check,
  DROP CONSTRAINT IF EXISTS chat_messages_type_check,
  DROP COLUMN IF EXISTS call_status,
  DROP COLUMN IF EXISTS call_type,
  DROP COLUMN IF EXISTS media_duration_sec,
  DROP COLUMN IF EXISTS media_url,
  DROP COLUMN IF EXISTS message_type;

ALTER TABLE media_assets DROP CONSTRAINT IF EXISTS media_assets_entity_type_check;
ALTER TABLE media_assets ADD CONSTRAINT media_assets_entity_type_check
  CHECK (entity_type IN (
    'REQUIREMENT',
    'WORKER_PORTFOLIO',
    'PROFILE_AVATAR',
    'VOICE_NOTE',
    'KYC_DOCUMENT',
    'DISPUTE_EVIDENCE'
  ));
