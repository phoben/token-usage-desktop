CREATE TABLE unassigned_suppressed (
  tool_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  event_key TEXT NOT NULL,
  hidden_at TEXT NOT NULL,
  PRIMARY KEY (tool_id, source_id, event_key)
);