import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import { account } from '../services/usage/account'
import { applyEvents } from '../services/usage/apply'
import { codexEvent } from '../services/usage/examples'
import { buildUsageReport } from '../services/usage/report'
import { createSqliteEventStore, readStoredEvents } from '../services/usage/sqlite-store'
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
    assertUsageReplay(path.join(root, 'usage.sqlite'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

function assertBaselineOnce(filePath: string): void {
  const first = new Database(filePath)
  migrate(first, bundledMigrations)
  const baselineAt = readAppliedAt(first, '0001_baseline')
  const usageAt = readAppliedAt(first, '0002_usage_events')
  first.close()

  const second = new Database(filePath)
  migrate(second, bundledMigrations)
  assert.equal(readAppliedAt(second, '0001_baseline'), baselineAt)
  assert.equal(readAppliedAt(second, '0002_usage_events'), usageAt)
  assert.equal(countRows(second, 'schema_migrations'), 2)
  second.close()
}

function assertProbeOnce(filePath: string): void {
  const migrations = [
    ...bundledMigrations,
    { version: '0009_probe', sql: probeSql },
  ]
  const first = new Database(filePath)
  migrate(first, migrations)
  const appliedAt = readAppliedAt(first, '0009_probe')
  first.close()

  const second = new Database(filePath)
  migrate(second, migrations)
  assert.equal(countRows(second, 'probe'), 1)
  assert.equal(countRows(second, 'schema_migrations'), 3)
  assert.equal(readAppliedAt(second, '0009_probe'), appliedAt)
  second.close()
}

function assertRejectsUnsorted(filePath: string): void {
  const db = new Database(filePath)
  assert.throws(
    () =>
      migrate(db, [
        { version: '0009_probe', sql: probeSql },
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

function assertUsageReplay(filePath: string): void {
  const db = new Database(filePath)
  migrate(db, bundledMigrations)
  const store = createSqliteEventStore(db)
  const first = applyEvents(store, [codexEvent])
  const second = applyEvents(store, [codexEvent])
  assert.equal(first.inserted, 1)
  assert.equal(second.inserted, 0)
  assert.equal(countRows(db, 'usage_events'), 1)
  const booked = account(codexEvent.usage)
  assert.equal(booked.total.state, 'known')
  if (booked.total.state === 'known') {
    assert.equal(booked.total.value, 110)
  }
  const report = buildUsageReport(
    readStoredEvents(db).map((event) => ({ event, projectId: null, projectName: null })),
    {
      projectId: null,
      toolId: null,
      model: null,
      startDay: '2026-12-03',
      endDay: '2026-12-03',
      today: '2026-12-03',
      timeZone: 'Asia/Shanghai',
    },
    [],
  )
  assert.equal(report.projectsInScope.length, 0)
  assert.equal(report.unassignedEventCount, 1)
  assert.equal(report.totals.total.state, 'known')
  if (report.totals.total.state === 'known') {
    assert.equal(report.totals.total.value, 110)
  }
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
