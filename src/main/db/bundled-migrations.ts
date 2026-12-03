import baseline from './migrations/0001_baseline.sql?raw'
import usageEvents from './migrations/0002_usage_events.sql?raw'

export const bundledMigrations = [
  { version: '0001_baseline', sql: baseline },
  { version: '0002_usage_events', sql: usageEvents },
] as const
