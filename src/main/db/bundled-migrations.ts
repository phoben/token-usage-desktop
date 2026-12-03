import baseline from './migrations/0001_baseline.sql?raw'
import usageEvents from './migrations/0002_usage_events.sql?raw'
import projectAssignment from './migrations/0003_project_assignment.sql?raw'

export const bundledMigrations = [
  { version: '0001_baseline', sql: baseline },
  { version: '0002_usage_events', sql: usageEvents },
  { version: '0003_project_assignment', sql: projectAssignment },
] as const
