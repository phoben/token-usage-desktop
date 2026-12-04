CREATE TABLE project_groups (
  group_id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  position INTEGER NOT NULL,
  built_in INTEGER NOT NULL DEFAULT 0
);

INSERT INTO project_groups (group_id, name, position, built_in) VALUES ('default', '默认分组', 0, 1);

ALTER TABLE projects ADD COLUMN group_id TEXT NOT NULL DEFAULT 'default';
ALTER TABLE projects ADD COLUMN sidebar_position INTEGER NOT NULL DEFAULT 0;
