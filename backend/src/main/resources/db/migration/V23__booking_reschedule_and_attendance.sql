CREATE TABLE IF NOT EXISTS booking_reschedule_requests (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id         UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  requested_by       UUID NOT NULL REFERENCES users(id),
  proposed_starts_at TIMESTAMPTZ NOT NULL,
  proposed_ends_at   TIMESTAMPTZ NOT NULL,
  reason             VARCHAR(500),
  status             VARCHAR(16) NOT NULL DEFAULT 'PENDING'
                     CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED')),
  responded_by       UUID REFERENCES users(id),
  responded_at       TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (proposed_ends_at > proposed_starts_at)
);

CREATE INDEX IF NOT EXISTS booking_reschedule_booking_idx
  ON booking_reschedule_requests(booking_id, created_at DESC);

CREATE TABLE IF NOT EXISTS booking_attendance_logs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id   UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  work_date    DATE NOT NULL,
  status       VARCHAR(16) NOT NULL CHECK (status IN ('PRESENT', 'HALF_DAY', 'ABSENT')),
  marked_by    UUID NOT NULL REFERENCES users(id),
  confirmed_by UUID REFERENCES users(id),
  confirmed_at TIMESTAMPTZ,
  note         VARCHAR(300),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (booking_id, work_date)
);

CREATE INDEX IF NOT EXISTS booking_attendance_booking_idx
  ON booking_attendance_logs(booking_id, work_date DESC);

-- Allow audio voice notes and KYC documents in media_assets
ALTER TABLE media_assets DROP CONSTRAINT IF EXISTS media_assets_entity_type_check;
ALTER TABLE media_assets ADD CONSTRAINT media_assets_entity_type_check
  CHECK (entity_type IN ('REQUIREMENT', 'WORKER_PORTFOLIO', 'PROFILE_AVATAR', 'VOICE_NOTE', 'KYC_DOCUMENT'));
