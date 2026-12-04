CREATE TABLE turn_durations (
  tool_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  turn_key TEXT NOT NULL,
  session_key TEXT NOT NULL,
  ended_at TEXT NOT NULL,
  model TEXT,
  duration_state TEXT NOT NULL,
  duration_ms INTEGER,
  revision INTEGER,
  PRIMARY KEY (tool_id, source_id, turn_key),
  CHECK (duration_state IN ('known', 'unknown', 'unsupported')),
  CHECK ((duration_state = 'known') = (duration_ms IS NOT NULL)),
  CHECK ((duration_state = 'known') = (duration_ms >= 0))
);