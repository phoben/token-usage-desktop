import Database from 'better-sqlite3'
import type BetterSqlite3 from 'better-sqlite3'
import { bundledMigrations } from './bundled-migrations'
import { migrate } from './migrate'

type SqliteDatabase = BetterSqlite3.Database

export function configureConnection(db: SqliteDatabase): void {
  db.pragma('foreign_keys = ON')
  db.pragma('journal_mode = WAL')
}

export function openLedgerFile(filePath: string): SqliteDatabase {
  const db = new Database(filePath)
  try {
    configureConnection(db)
    migrate(db, bundledMigrations)
    return db
  } catch (error) {
    db.close()
    throw error
  }
}
