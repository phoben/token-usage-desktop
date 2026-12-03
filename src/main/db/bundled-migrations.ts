import baseline from './migrations/0001_baseline.sql?raw'

export const bundledMigrations = [{ version: '0001_baseline', sql: baseline }] as const
