import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import { bundledMigrations } from './bundled-migrations'
import { resolveDatabasePath } from './database-path'
import { migrate } from './migrate'
import { configureConnection } from './open-database'

const probeSql = `CREATE TABLE probe (id INTEGER PRIMARY KEY);
INSERT INTO probe (id) VALUES (1);`

function main(): void {
  assert.equal(
    resolveDatabasePath({ userData: 'C:\\ledger-data', explicitPath: 'D:\\temp\\custom.sqlite' }),
    'D:\\temp\\custom.sqlite',
  )
  assert.equal(
    resolveDatabasePath({ userData: 'C:\\ledger-data' }),
    path.join('C:\\ledger-data', 'ledger.sqlite'),
  )
  assert.equal(
    resolveDatabasePath({ userData: 'C:\\ledger-data', explicitPath: '' }),
    path.join('C:\\ledger-data', 'ledger.sqlite'),
  )

  const root = mkdtempSync(path.join(tmpdir(), 'ledger-db-'))
  try {
    assertBaselineOnce(path.join(root, 'baseline.sqlite'))
    assertProbeOnce(path.join(root, 'probe.sqlite'))
    assertRejectsUnsorted(path.join(root, 'unsorted.sqlite'))
    assertConnectionPragmas(path.join(root, 'pragmas.sqlite'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

function assertBaselineOnce(filePath: string): void {
  const first = new Database(filePath)
  migrate(first, bundledMigrations)
  const appliedAt = readAppliedAt(first, '0001_baseline')
  first.close()

  const second = new Database(filePath)
  migrate(second, bundledMigrations)
  assert.equal(readAppliedAt(second, '0001_baseline'), appliedAt)
  assert.equal(countRows(second, 'schema_migrations'), 1)
  second.close()
}

function assertProbeOnce(filePath: string): void {
  const migrations = [
    ...bundledMigrations,
    { version: '0002_probe', sql: probeSql },
  ]
  const first = new Database(filePath)
  migrate(first, migrations)
  const appliedAt = readAppliedAt(first, '0002_probe')
  first.close()

  const second = new Database(filePath)
  migrate(second, migrations)
  assert.equal(countRows(second, 'probe'), 1)
  assert.equal(countRows(second, 'schema_migrations'), 2)
  assert.equal(readAppliedAt(second, '0002_probe'), appliedAt)
  second.close()
}

function assertRejectsUnsorted(filePath: string): void {
  const db = new Database(filePath)
  assert.throws(
    () =>
      migrate(db, [
        { version: '0002_probe', sql: probeSql },
        ...bundledMigrations,
      ]),
    /迁移版本必须递增/,
  )
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'probe'")
    .all()
  assert.equal(tables.length, 0)
  db.close()
}

function assertConnectionPragmas(filePath: string): void {
  const db = new Database(filePath)
  configureConnection(db)
  assert.equal(db.pragma('foreign_keys', { simple: true }), 1)
  assert.equal(db.pragma('journal_mode', { simple: true }), 'wal')
  db.close()
}

function readAppliedAt(db: Database.Database, version: string): string {
  const row = db.prepare('SELECT applied_at FROM schema_migrations WHERE version = ?').get(version)
  if (typeof row !== 'object' || row === null || !('applied_at' in row)) {
    throw new Error(`缺少迁移记录: ${version}`)
  }
  const appliedAt = row.applied_at
  if (typeof appliedAt !== 'string') {
    throw new Error(`迁移时间无效: ${version}`)
  }
  return appliedAt
}

function countRows(db: Database.Database, table: string): number {
  const row = db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get()
  if (typeof row !== 'object' || row === null || !('count' in row) || typeof row.count !== 'number') {
    throw new Error(`无法统计 ${table}`)
  }
  return row.count
}

try {
  main()
} catch (error) {
  console.error(error)
  process.exit(1)
}

console.log('db check ok')
process.exit(0)
