CREATE TABLE projects (
  project_id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL
);

CREATE TABLE project_directories (
  project_id TEXT NOT NULL,
  directory_key TEXT NOT NULL,
  label TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (project_id, directory_key)
);

CREATE TABLE event_assignments (
  tool_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  event_key TEXT NOT NULL,
  project_id TEXT NOT NULL,
  PRIMARY KEY (tool_id, source_id, event_key)
);

CREATE TABLE event_workspaces (
  tool_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  event_key TEXT NOT NULL,
  directory_key TEXT NOT NULL,
  label TEXT NOT NULL,
  repo_id TEXT,
  PRIMARY KEY (tool_id, source_id, event_key)
);

CREATE TABLE workspace_memory (
  repo_id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL
);
