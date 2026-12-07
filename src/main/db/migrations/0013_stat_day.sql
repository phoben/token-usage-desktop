ALTER TABLE usage_events ADD COLUMN stat_day TEXT;

CREATE INDEX idx_usage_events_stat_day ON usage_events(stat_day);

ALTER TABLE turn_durations ADD COLUMN ended_stat_day TEXT;

CREATE INDEX idx_turn_durations_ended_stat_day ON turn_durations(ended_stat_day);