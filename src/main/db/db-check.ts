import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import { account } from '../services/usage/account'
import { applyEvents } from '../services/usage/apply'
import {
  assignSelected,
  copyKnownDirectoryLabels,
  ensureProject,
  readMemory,
  readPlacements,
  readSuppressedUnassigned,
  replaceDirectories,
  suppressUnassigned,
  writeWorkspace,
} from '../services/usage/assignment-store'
import { projectForNewRecord } from '../services/usage/attribution'
import { claudeFinal, codexEvent } from '../services/usage/examples'
import { eventIdentity } from '../services/usage/event'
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
    assertAssignmentPersists(path.join(root, 'assignment.sqlite'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

function assertBaselineOnce(filePath: string): void {
  const first = new Database(filePath)
  migrate(first, bundledMigrations)
  const baselineAt = readAppliedAt(first, '0001_baseline')
  const usageAt = readAppliedAt(first, '0002_usage_events')
  const assignmentAt = readAppliedAt(first, '0003_project_assignment')
  const filesAt = readAppliedAt(first, '0004_source_files')
  const profileAt = readAppliedAt(first, '0005_repository_profile')
  const suppressedAt = readAppliedAt(first, '0006_unassigned_suppressed')
  const sessionsAt = readAppliedAt(first, '0007_event_sessions')
  const titleAt = readAppliedAt(first, '0008_session_title')
  const turnDurationsAt = readAppliedAt(first, '0009_turn_durations')
  const reportIndexesAt = readAppliedAt(first, '0010_report_indexes')
  const projectGroupsAt = readAppliedAt(first, '0011_project_groups')
  const sourceFileFailuresAt = readAppliedAt(first, '0012_source_file_failures')
  const statDayAt = readAppliedAt(first, '0013_stat_day')
  first.close()

  const second = new Database(filePath)
  migrate(second, bundledMigrations)
  assert.equal(readAppliedAt(second, '0001_baseline'), baselineAt)
  assert.equal(readAppliedAt(second, '0002_usage_events'), usageAt)
  assert.equal(readAppliedAt(second, '0003_project_assignment'), assignmentAt)
  assert.equal(readAppliedAt(second, '0004_source_files'), filesAt)
  assert.equal(readAppliedAt(second, '0005_repository_profile'), profileAt)
  assert.equal(readAppliedAt(second, '0006_unassigned_suppressed'), suppressedAt)
  assert.equal(readAppliedAt(second, '0007_event_sessions'), sessionsAt)
  assert.equal(readAppliedAt(second, '0008_session_title'), titleAt)
  assert.equal(readAppliedAt(second, '0009_turn_durations'), turnDurationsAt)
  assert.equal(readAppliedAt(second, '0010_report_indexes'), reportIndexesAt)
  assert.equal(readAppliedAt(second, '0011_project_groups'), projectGroupsAt)
  assert.equal(readAppliedAt(second, '0012_source_file_failures'), sourceFileFailuresAt)
  assert.equal(readAppliedAt(second, '0013_stat_day'), statDayAt)
  assert.equal(countRows(second, 'schema_migrations'), 13)
  assert.equal(countRows(second, 'project_groups'), 1)
  assert.equal(indexCount(second, 'usage_events_occurred_at'), 1)
  assert.equal(indexCount(second, 'turn_durations_ended_at'), 1)
  assert.equal(indexCount(second, 'idx_usage_events_stat_day'), 1)
  assert.equal(indexCount(second, 'idx_turn_durations_ended_stat_day'), 1)
  const columns = second.prepare('PRAGMA table_info(source_files)').all() as { name: string }[]
  assert.deepEqual(
    columns.map((column) => column.name).sort(),
    ['complete', 'fail_count', 'mtime_ms', 'parser_version', 'path_hash', 'size_bytes', 'tool_id'],
  )
  const projectColumns = second.prepare('PRAGMA table_info(projects)').all() as { name: string }[]
  assert.deepEqual(
    projectColumns.map((column) => column.name).sort(),
    ['author_email', 'author_name', 'branch_name', 'group_id', 'name', 'owner_name', 'project_id', 'remote_url', 'sidebar_position'],
  )
  const sessionColumns = second.prepare('PRAGMA table_info(event_sessions)').all() as { name: string }[]
  assert.deepEqual(
    sessionColumns.map((column) => column.name).sort(),
    ['event_key', 'session_key', 'source_id', 'started_at', 'title', 'tool_id'],
  )
  const turnColumns = second.prepare('PRAGMA table_info(turn_durations)').all() as { name: string }[]
  assert.deepEqual(
    turnColumns.map((column) => column.name).sort(),
    ['duration_ms', 'duration_state', 'ended_at', 'ended_stat_day', 'model', 'revision', 'session_key', 'source_id', 'tool_id', 'turn_key'],
  )
  second.close()
}

function assertProbeOnce(filePath: string): void {
  const migrations = [
    ...bundledMigrations,
    { version: '0014_probe', sql: probeSql },
  ]
  const first = new Database(filePath)
  migrate(first, migrations)
  const appliedAt = readAppliedAt(first, '0014_probe')
  first.close()

  const second = new Database(filePath)
  migrate(second, migrations)
  assert.equal(countRows(second, 'probe'), 1)
  assert.equal(countRows(second, 'schema_migrations'), 14)
  assert.equal(readAppliedAt(second, '0014_probe'), appliedAt)
  second.close()
}

function assertRejectsUnsorted(filePath: string): void {
  const db = new Database(filePath)
  assert.throws(
    () =>
      migrate(db, [
        { version: '0010_probe', sql: probeSql },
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
  const store = createSqliteEventStore(db, 'Asia/Shanghai')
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
    readStoredEvents(db).map((event) => ({ event, projectId: null,
      groupId: null, projectName: null })),
    {
      projectId: null,
      groupId: null,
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

function assertAssignmentPersists(filePath: string): void {
  const db = new Database(filePath)
  migrate(db, bundledMigrations)
  applyEvents(createSqliteEventStore(db, 'Asia/Shanghai'), [codexEvent, claudeFinal])
  ensureProject(db, 'sample-project', '样本项目')
  replaceDirectories(db, 'sample-project', [
    { directoryKey: 'dir-main', label: '主目录' },
    { directoryKey: 'dir-wt-a', label: '工作区一' },
    { directoryKey: 'dir-wt-b', label: '工作区二' },
    { directoryKey: 'dir-clone', label: '克隆' },
  ])
  const shared = { directoryKey: 'dir-main', label: '主目录', repoId: 'sample-repo' }
  writeWorkspace(db, codexEvent, shared)
  writeWorkspace(db, claudeFinal, shared)
  db.prepare(`UPDATE event_workspaces SET label = ? WHERE directory_key = ?`).run('目录 abcd', 'dir-main')
  assignSelected(db, {
    identities: [codexEvent],
    projectId: 'sample-project',
    repoIdsToRemember: ['sample-repo'],
  })
  const usageRows = countRows(db, 'usage_events')
  db.close()

  const reopened = new Database(filePath)
  const placements = readPlacements(reopened)
  const memory = readMemory(reopened)
  assert.equal(placements.get(eventIdentity(codexEvent))?.projectId, 'sample-project')
  assert.equal(placements.get(eventIdentity(codexEvent))?.directory?.label, '主目录')
  assert.equal(copyKnownDirectoryLabels(reopened), true)
  const storedLabel = reopened.prepare(`SELECT label FROM event_workspaces WHERE directory_key = ?`).get('dir-main') as { label: string }
  assert.equal(storedLabel.label, '主目录')
  assert.equal(placements.has(eventIdentity(claudeFinal)), false)
  assert.deepEqual(memory, [{ repoId: 'sample-repo', projectId: 'sample-project' }])
  assert.equal(projectForNewRecord(shared, memory), 'sample-project')
  assert.equal(projectForNewRecord({ ...shared, repoId: null }, memory), null)
  assert.equal(countRows(reopened, 'usage_events'), usageRows)
  suppressUnassigned(reopened, [claudeFinal])
  assert.equal(readSuppressedUnassigned(reopened).has(eventIdentity(claudeFinal)), true)
  const report = buildUsageReport(
    readStoredEvents(reopened).map((event) => {
      const placed = placements.get(eventIdentity(event))
      return {
        event,
        projectId: placed?.projectId ?? null,
        projectName: placed?.projectName ?? null,
        directory: placed?.directory ?? null,
        directories: placed?.directories ?? [],
      }
    }),
    {
      projectId: null,
      groupId: null,
      toolId: null,
      model: null,
      startDay: '2026-12-03',
      endDay: '2026-12-03',
      today: '2026-12-03',
      timeZone: 'Asia/Shanghai',
    },
    [],
    { suppressedUnassignedIds: readSuppressedUnassigned(reopened) },
  )
  assert.equal(report.unassignedEventCount, 0)
  assert.equal(report.projectsInScope[0]?.directories?.length, 4)
  assert.equal(report.totals.total.state, 'known')
  if (report.totals.total.state === 'known') {
    assert.equal(report.totals.total.value, 219)
  }
  reopened.close()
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

function indexCount(db: Database.Database, name: string): number {
  const row = db.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'index' AND name = ?").get(name)
  if (typeof row !== 'object' || row === null || !('count' in row) || typeof row.count !== 'number') {
    throw new Error('索引数量无法读取')
  }
  return row.count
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
