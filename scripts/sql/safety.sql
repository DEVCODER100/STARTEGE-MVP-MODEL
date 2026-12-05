-- Age and content-safety schema. Additive and safe to re-run.
-- NOT RUN on any database yet. Try it on a Neon branch first (scripts/db-migrate-safety.mjs).
-- age_band NULL means "not asked yet". Date of birth itself is never stored.
ALTER TABLE users ADD COLUMN IF NOT EXISTS age_band text CHECK (age_band IN ('under_16','16_17','18_plus'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS age_checked_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending_consent','suspended'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS status_reason text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS status_changed_at timestamptz;

CREATE TABLE IF NOT EXISTS policy_acceptances (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document    text NOT NULL CHECK (document IN ('terms','privacy')),
  version     text NOT NULL,
  accepted_by text NOT NULL DEFAULT 'user' CHECK (accepted_by IN ('user','parent')),
  method      text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_policy_acceptances_user ON policy_acceptances(user_id, accepted_at DESC);

-- No text and no image is ever stored here. Only kind 'violation' counts toward suspension.
CREATE TABLE IF NOT EXISTS moderation_events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('violation','check_failed')),
  stage      text NOT NULL,
  category   text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_moderation_events_user ON moderation_events(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS content_reports (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  image_url   text NOT NULL,
  reason      text NOT NULL CHECK (reason IN ('sexual','hate_or_abuse','violence','real_person','other')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_content_reports_open ON content_reports(created_at DESC) WHERE resolved_at IS NULL;

-- Needed by sign-up retry blocking (same statements as scripts/sql/rate-limits.sql).
CREATE TABLE IF NOT EXISTS rate_limits (
  key          text PRIMARY KEY,
  window_start timestamptz NOT NULL DEFAULT now(),
  count        integer NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhook_events (
  event_id    text PRIMARY KEY,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_daily_usage_day ON daily_usage(day);
