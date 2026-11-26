-- Phase 4: Repeat Booking ("My Crew", 1-Tap Rehire & 90-Day Idle Nudge Deduplication)
-- Preserves V1-V26 invariants. Feature-flagged behind FEATURE_MY_CREW=false by default.
-- Rollback guide: backend/src/main/resources/db/rollback/R27__repeat_work_my_crew.sql

CREATE TABLE customer_nudge_preferences (
  customer_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  rehire_nudges_opt_out boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER touch_customer_nudge_preferences
  BEFORE UPDATE ON customer_nudge_preferences
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE rehire_nudges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  worker_id uuid NOT NULL REFERENCES worker_profiles(user_id) ON DELETE CASCADE,
  last_booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  nudge_type varchar(32) NOT NULL DEFAULT 'IDLE_90_DAYS'
    CHECK (nudge_type IN ('IDLE_90_DAYS', 'SEASONAL_CHECKIN')),
  sent_at timestamptz NOT NULL DEFAULT now(),
  dismissed_at timestamptz,
  UNIQUE (customer_id, worker_id, last_booking_id, nudge_type)
);

CREATE INDEX rehire_nudges_customer_idx ON rehire_nudges(customer_id, sent_at DESC);
CREATE INDEX bookings_completed_ends_idx ON bookings(status, ends_at DESC);
