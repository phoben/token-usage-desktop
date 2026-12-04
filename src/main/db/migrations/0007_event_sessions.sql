CREATE TABLE event_sessions (
  tool_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  event_key TEXT NOT NULL,
  session_key TEXT NOT NULL,
  started_at TEXT NOT NULL,
  PRIMARY KEY (tool_id, source_id, event_key)
);
