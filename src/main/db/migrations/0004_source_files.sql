CREATE TABLE source_files (
  tool_id TEXT NOT NULL,
  path_hash TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  mtime_ms INTEGER NOT NULL,
  parser_version INTEGER NOT NULL,
  complete INTEGER NOT NULL,
  PRIMARY KEY (tool_id, path_hash)
);
