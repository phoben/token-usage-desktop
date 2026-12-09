import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import Database from 'better-sqlite3'
import { migrate, type SqlMigration } from '../../../../db/migrate'
import { applyAttribution } from '../../../usage/apply-attribution'
import { writeEventSessions } from '../../../usage/assignment-store'
import { loadUsageReport } from '../../../usage/load-report'
import { metricValue } from '../../../usage/metric'
import { invalidateReportSourceCache } from '../../../usage/report-source-cache'
import { createSqliteEventStore } from '../../../usage/sqlite-store'
import { createSqliteTurnDurationStore } from '../../../usage/turn-duration-store'
import { isExcludedSessionFile } from '../../session-exclusion'
import { scanSessionFiles } from '../../session-scan'
import { createSqliteCheckpointStore } from '../../source-file-store'
import { createAntigravityAdapter } from './adapter'

const fixturePath = 'tests/fixtures/antigravity/sanitized-transcript.jsonl'
const timeZone = 'Asia/Shanghai'

function encodeVarint(value: number | bigint): Uint8Array {
  let n = typeof value === 'bigint' ? value : BigInt(value)
  const out: number[] = []
  while (n >= 0x80n) {
    out.push(Number(n & 0x7fn) | 0x80)
    n >>= 7n
  }
  out.push(Number(n))
  return Uint8Array.from(out)
}

function encodeVarintField(fieldNumber: number, value: number): Uint8Array {
  return Buffer.concat([encodeVarint((fieldNumber << 3) | 0), encodeVarint(value)])
}

function encodeBytesField(fieldNumber: number, bytes: Uint8Array): Uint8Array {
  return Buffer.concat([encodeVarint((fieldNumber << 3) | 2), encodeVarint(bytes.length), bytes])
}

function encodeStringField(fieldNumber: number, value: string): Uint8Array {
  return encodeBytesField(fieldNumber, Buffer.from(value, 'utf8'))
}

function encodeTimestamp(ms: number): Uint8Array {
  const sec = Math.floor(ms / 1000)
  const nanos = (ms % 1000) * 1_000_000
  return Buffer.concat([encodeVarintField(1, sec), encodeVarintField(2, nanos)])
}

function encodeStepMeta(createdMs: number, completedMs: number | null): Uint8Array {
  const parts: Uint8Array[] = [encodeBytesField(1, encodeTimestamp(createdMs))]
  if (completedMs !== null) {
    parts.push(encodeBytesField(8, encodeTimestamp(completedMs)))
  }
  return Buffer.concat(parts)
}

function createCompanionDb(dbPath: string, workspaceUri: string, repoUrl: string, branch: string): void {
  mkdirSync(path.dirname(dbPath), { recursive: true })
  const db = new Database(dbPath)
  db.exec(
    'CREATE TABLE trajectory_metadata_blob (id TEXT PRIMARY KEY, data BLOB);' +
      'CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, metadata BLOB);',
  )
  const repoBytes = Buffer.concat([encodeStringField(1, 'sample/demo-repo'), encodeStringField(2, repoUrl)])
  const wsBytes = Buffer.concat([
    encodeStringField(1, workspaceUri),
    encodeStringField(2, workspaceUri),
    encodeBytesField(3, repoBytes),
    encodeStringField(4, branch),
  ])
  const blob = encodeBytesField(1, wsBytes)
  db.prepare('INSERT INTO trajectory_metadata_blob (id, data) VALUES (?, ?)').run('main', blob)

  const base = Date.parse('2026-12-09T01:00:00Z')
  db.prepare('INSERT INTO steps (idx, step_type, metadata) VALUES (?, ?, ?)').run(0, 14, encodeStepMeta(base, null))
  db.prepare('INSERT INTO steps (idx, step_type, metadata) VALUES (?, ?, ?)').run(
    1,
    15,
    encodeStepMeta(base + 1_000, base + 5_000),
  )
  db.prepare('INSERT INTO steps (idx, step_type, metadata) VALUES (?, ?, ?)').run(
    3,
    15,
    encodeStepMeta(base + 6_000, base + 12_000),
  )
  db.prepare('INSERT INTO steps (idx, step_type, metadata) VALUES (?, ?, ?)').run(
    5,
    23,
    encodeStepMeta(base + 12_000, base + 25_000),
  )
  db.close()
}

function openTestLedgerDatabase(filePath: string): Database.Database {
  const migrationsDir = path.resolve(import.meta.dirname, '../../../../db/migrations')
  const migrations: SqlMigration[] = readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => ({
      version: name.slice(0, -4),
      sql: readFileSync(path.join(migrationsDir, name), 'utf8'),
    }))
  const db = new Database(filePath)
  db.pragma('foreign_keys = ON')
  db.pragma('journal_mode = WAL')
  migrate(db, migrations)
  return db
}

test('sanitized Antigravity fixture reconciles into SQLite with zero duplicate on rescan and handles append + exclusion', async () => {
  const fixtureText = readFileSync(fixturePath, 'utf8')
  assert.equal(fixtureText.includes('NINGMEI'), false)
  assert.equal(fixtureText.includes('clue-ruoyi'), false)

  const root = mkdtempSync(path.join(tmpdir(), 'ledger-agy-reconcile-'))
  try {
    const cliRoot = path.join(root, 'cli')
    const convId = '11111111-1111-4111-8111-111111111111'
    const transcriptPath = path.join(cliRoot, 'brain', convId, '.system_generated', 'logs', 'transcript.jsonl')
    const dbFile = path.join(cliRoot, 'conversations', `${convId}.db`)
    mkdirSync(path.dirname(transcriptPath), { recursive: true })
    copyFileSync(fixturePath, transcriptPath)
    createCompanionDb(dbFile, 'file:///E:/demo/project-a', 'git@example.invalid:sample/demo-repo.git', 'main')

    const ledgerPath = path.join(root, 'ledger.sqlite')
    const database = openTestLedgerDatabase(ledgerPath)
    try {
      const adapter = createAntigravityAdapter([{ kind: 'direct', path: cliRoot }])
      const checkpoints = createSqliteCheckpointStore(database)
      const store = createSqliteEventStore(database, timeZone)
      const durationStore = createSqliteTurnDurationStore(database, timeZone)

      const runScan = async (excluded: readonly string[] = []): Promise<void> => {
        await scanSessionFiles({
          adapters: [adapter],
          store,
          durationStore,
          checkpoints,
          timeZone,
          now: new Date('2026-12-09T09:00:00+08:00'),
          commit: (work) => database.transaction(work)(),
          attribute: (items) => applyAttribution(database, items),
          rememberSession: (events, session) => writeEventSessions(database, events, session),
          excludedDirectories: () => excluded,
        })
        invalidateReportSourceCache()
      }

      await runScan()

      const query = {
        projectId: null,
        groupId: null,
        toolId: 'antigravity',
        model: null,
        startDay: '2026-12-09',
        endDay: '2026-12-09',
        today: '2026-12-09',
        timeZone,
      }

      const firstReport = loadUsageReport(database, [adapter.descriptor], query, { includeSessions: true })
      assert.equal(firstReport.projectsInScope.length, 1)
      assert.equal(firstReport.projectsInScope[0]?.projectName, 'sample/demo-repo')
      assert.equal(firstReport.unassignedEventCount, 0)
      assert.equal(metricValue(firstReport.totals.input), 553127)
      assert.equal(metricValue(firstReport.totals.cache), 526709)
      assert.equal(metricValue(firstReport.totals.output), 9156)
      assert.equal(metricValue(firstReport.totals.total), 562283)
      assert.equal(metricValue(firstReport.totals.duration), 25_000)

      const sessionLabel = firstReport.projectsInScope[0]?.workspaces[0]?.tools[0]?.sessions[0]?.label
      assert.equal(sessionLabel, 'Sanitized benchmark session prompt')

      const rawDbDump = JSON.stringify(database.prepare('SELECT event_key, model FROM usage_events').all())
      assert.equal(rawDbDump.includes(convId), false)
      assert.equal(rawDbDump.includes('Sanitized benchmark'), false)

      // Rescan unchanged -> zero changes
      const countBefore = (database.prepare('SELECT COUNT(*) AS cnt FROM usage_events').get() as { cnt: number }).cnt
      await runScan()
      const countAfter = (database.prepare('SELECT COUNT(*) AS cnt FROM usage_events').get() as { cnt: number }).cnt
      assert.equal(countAfter, countBefore)

      // Append a new step and advance mtime -> increments by appended step only
      const appendedLine = JSON.stringify({
        step_index: 6,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        created_at: '2026-12-09T01:01:00Z',
        model: 'gemini-4-hydrogen-high',
        input_tokens: 100,
        cache_read_tokens: 200,
        output_tokens: 50,
      })
      writeFileSync(transcriptPath, `${readFileSync(transcriptPath, 'utf8')}${appendedLine}\n`, 'utf8')
      utimesSync(transcriptPath, new Date(Date.now() + 5_000), new Date(Date.now() + 5_000))
      await runScan()
      invalidateReportSourceCache()

      const appendedReport = loadUsageReport(database, [adapter.descriptor], query, { includeSessions: true })
      assert.equal(metricValue(appendedReport.totals.input), 553127 + 300)
      assert.equal(metricValue(appendedReport.totals.cache), 526709 + 200)
      assert.equal(metricValue(appendedReport.totals.output), 9156 + 50)
      assert.equal(metricValue(appendedReport.totals.total), 562283 + 350)

      // Excluded workspace directory detection & report omission
      assert.equal(await isExcludedSessionFile(transcriptPath, ['E:\\demo\\project-a']), true)
      const excludedReport = loadUsageReport(database, [adapter.descriptor], query, {
        excludedDirectories: ['E:\\demo\\project-a'],
      })
      assert.equal(excludedReport.projectsInScope.length, 0)
      assert.equal(excludedReport.omittedWorkspaces.length, 1)
      assert.equal(excludedReport.omittedWorkspaces[0]?.label, 'E:\\demo\\project-a')
    } finally {
      database.close()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
