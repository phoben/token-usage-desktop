import baseline from './migrations/0001_baseline.sql?raw'
import usageEvents from './migrations/0002_usage_events.sql?raw'
import projectAssignment from './migrations/0003_project_assignment.sql?raw'
import sourceFiles from './migrations/0004_source_files.sql?raw'
import repositoryProfile from './migrations/0005_repository_profile.sql?raw'
import unassignedSuppressed from './migrations/0006_unassigned_suppressed.sql?raw'
import eventSessions from './migrations/0007_event_sessions.sql?raw'
import sessionTitle from './migrations/0008_session_title.sql?raw'

export const bundledMigrations = [
  { version: '0001_baseline', sql: baseline },
  { version: '0002_usage_events', sql: usageEvents },
  { version: '0003_project_assignment', sql: projectAssignment },
  { version: '0004_source_files', sql: sourceFiles },
  { version: '0005_repository_profile', sql: repositoryProfile },
  { version: '0006_unassigned_suppressed', sql: unassignedSuppressed },
  { version: '0007_event_sessions', sql: eventSessions },
  { version: '0008_session_title', sql: sessionTitle },
] as const
