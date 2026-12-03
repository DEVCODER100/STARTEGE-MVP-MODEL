-- Shared rate limits and webhook de-duplication. Additive and safe to re-run.
-- NOT RUN YET. Run on a Neon branch first.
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
