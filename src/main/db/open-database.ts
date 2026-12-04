import { app } from 'electron'
import type BetterSqlite3 from 'better-sqlite3'
import { openLedgerFile } from './connection'
import { resolveDatabasePath } from './database-path'

type SqliteDatabase = BetterSqlite3.Database

export { configureConnection } from './connection'

export function openLedgerDatabase(explicitPath?: string): SqliteDatabase {
  return openLedgerFile(
    resolveDatabasePath({
      userData: app.getPath('userData'),
      ...(explicitPath === undefined ? {} : { explicitPath }),
    }),
  )
}
