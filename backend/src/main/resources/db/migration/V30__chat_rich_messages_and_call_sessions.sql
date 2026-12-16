-- Additive V30: Rich chat messages (voice notes, chat images, real server-logged call receipts)
-- and persistent WebRTC signaling sessions for private in-app voice & video calls.

ALTER TABLE media_assets DROP CONSTRAINT IF EXISTS media_assets_entity_type_check;
ALTER TABLE media_assets ADD CONSTRAINT media_assets_entity_type_check
  CHECK (entity_type IN (
    'REQUIREMENT',
    'WORKER_PORTFOLIO',
    'PROFILE_AVATAR',
    'VOICE_NOTE',
    'KYC_DOCUMENT',
    'DISPUTE_EVIDENCE',
    'CHAT_IMAGE'
  ));

ALTER TABLE chat_messages
  ADD COLUMN IF NOT EXISTS message_type VARCHAR(24) NOT NULL DEFAULT 'TEXT',
  ADD COLUMN IF NOT EXISTS media_url VARCHAR(512),
  ADD COLUMN IF NOT EXISTS media_duration_sec INT,
  ADD COLUMN IF NOT EXISTS call_type VARCHAR(16),
  ADD COLUMN IF NOT EXISTS call_status VARCHAR(24);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chat_messages_type_check') THEN
    ALTER TABLE chat_messages
      ADD CONSTRAINT chat_messages_type_check
      CHECK (message_type IN ('TEXT', 'VOICE_NOTE', 'IMAGE', 'CALL_LOG'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chat_messages_media_duration_check') THEN
    ALTER TABLE chat_messages
      ADD CONSTRAINT chat_messages_media_duration_check
      CHECK (media_duration_sec IS NULL OR (media_duration_sec >= 0 AND media_duration_sec <= 7200));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chat_messages_call_type_check') THEN
    ALTER TABLE chat_messages
      ADD CONSTRAINT chat_messages_call_type_check
      CHECK (call_type IS NULL OR call_type IN ('VOICE', 'VIDEO'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chat_messages_call_status_check') THEN
    ALTER TABLE chat_messages
      ADD CONSTRAINT chat_messages_call_status_check
      CHECK (call_status IS NULL OR call_status IN ('COMPLETED', 'MISSED', 'DECLINED', 'CANCELLED'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS chat_call_sessions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id    UUID NOT NULL REFERENCES chat_threads(id) ON DELETE CASCADE,
  booking_id   UUID NOT NULL REFERENCES bookings(id),
  caller_id    UUID NOT NULL REFERENCES users(id),
  callee_id    UUID NOT NULL REFERENCES users(id),
  call_type    VARCHAR(16) NOT NULL CHECK (call_type IN ('VOICE', 'VIDEO')),
  status       VARCHAR(24) NOT NULL CHECK (status IN ('RINGING', 'ACTIVE', 'ENDED', 'MISSED', 'DECLINED', 'CANCELLED')),
  offer_sdp    TEXT,
  answer_sdp   TEXT,
  started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  answered_at  TIMESTAMPTZ,
  ended_at     TIMESTAMPTZ,
  duration_sec INT CHECK (duration_sec IS NULL OR duration_sec >= 0)
);

CREATE INDEX IF NOT EXISTS ccs_callee_status_idx
  ON chat_call_sessions (callee_id, status, started_at DESC);

CREATE INDEX IF NOT EXISTS ccs_thread_started_idx
  ON chat_call_sessions (thread_id, started_at DESC);

CREATE TABLE IF NOT EXISTS chat_call_signals (
  id          BIGSERIAL PRIMARY KEY,
  call_id     UUID NOT NULL REFERENCES chat_call_sessions(id) ON DELETE CASCADE,
  sender_id   UUID NOT NULL REFERENCES users(id),
  signal_type VARCHAR(24) NOT NULL CHECK (signal_type IN ('OFFER', 'ANSWER', 'ICE_CANDIDATE', 'HANGUP', 'DECLINE', 'MUTE_STATE')),
  payload     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ccsig_call_id_idx
  ON chat_call_signals (call_id, id);
