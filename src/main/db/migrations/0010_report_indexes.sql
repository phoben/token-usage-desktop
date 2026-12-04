CREATE INDEX IF NOT EXISTS usage_events_occurred_at ON usage_events (occurred_at);
CREATE INDEX IF NOT EXISTS turn_durations_ended_at ON turn_durations (ended_at);
