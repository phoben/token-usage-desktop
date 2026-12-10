import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import Database from 'better-sqlite3'
import { migrate, type SqlMigration } from '../../../../db/migrate'
import { applyAttribution } from '../../../usage/apply-attribution'
import { createSqliteEventStore } from '../../../usage/sqlite-store'
import { createSqliteTurnDurationStore } from '../../../usage/turn-duration-store'
import { scanSessionFiles } from '../../session-scan'
import { createSqliteCheckpointStore } from '../../source-file-store'
import { sessionParserVersion } from '../../parser-version'
import { createAntigravityAdapter } from './adapter'
import {
  backfillAntigravityWorkspaces,
  reconcileSkippedAntigravityFile,
  resetAntigravityWorkspaceBackfillCacheForTests,
} from './workspace-backfill'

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

function createCompanionDb(dbPath: string, workspaceUri: string): void {
  mkdirSync(path.dirname(dbPath), { recursive: true })
  const db = new Database(dbPath)
  db.exec(
    'CREATE TABLE trajectory_metadata_blob (id TEXT PRIMARY KEY, data BLOB);' +
      'CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, metadata BLOB);',
  )
  const wsBytes = Buffer.concat([encodeStringField(1, workspaceUri), encodeStringField(2, workspaceUri)])
  const blob = encodeBytesField(1, wsBytes)
  db.prepare('INSERT INTO trajectory_metadata_blob (id, data) VALUES (?, ?)').run('main', blob)
  const base = Date.parse('2026-12-09T01:00:00Z')
  db.prepare('INSERT INTO steps (idx, step_type, metadata) VALUES (?, ?, ?)').run(0, 14, encodeStepMeta(base, null))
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

test('backfill writes workspace when first scan missed companion db', async () => {
  resetAntigravityWorkspaceBackfillCacheForTests()
  const root = mkdtempSync(path.join(tmpdir(), 'agy-workspace-backfill-'))
  try {
    const cliRoot = path.join(root, 'cli')
    const convId = '22222222-2222-4222-8222-222222222222'
    const transcriptPath = path.join(cliRoot, 'brain', convId, '.system_generated', 'logs', 'transcript.jsonl')
    const dbFile = path.join(cliRoot, 'conversations', `${convId}.db`)
    mkdirSync(path.dirname(transcriptPath), { recursive: true })
    copyFileSync(fixturePath, transcriptPath)

    const ledgerPath = path.join(root, 'ledger.sqlite')
    const database = openTestLedgerDatabase(ledgerPath)
    try {
      const adapter = createAntigravityAdapter([{ kind: 'direct', path: cliRoot }])
      const checkpoints = createSqliteCheckpointStore(database)
      const store = createSqliteEventStore(database, timeZone)
      const durationStore = createSqliteTurnDurationStore(database, timeZone)

      await scanSessionFiles({
        adapters: [adapter],
        store,
        durationStore,
        checkpoints,
        timeZone,
        parserVersion: sessionParserVersion,
        now: new Date('2026-12-09T09:00:00+08:00'),
        commit: (work) => database.transaction(work)(),
      })

      const missingBefore = (
        database
          .prepare(
            `SELECT COUNT(*) AS cnt
             FROM usage_events e
             LEFT JOIN event_workspaces w
               ON w.tool_id = e.tool_id AND w.source_id = e.source_id AND w.event_key = e.event_key
             WHERE e.tool_id = 'antigravity' AND w.tool_id IS NULL`,
          )
          .get() as { cnt: number }
      ).cnt
      assert.ok(missingBefore > 0)

      createCompanionDb(dbFile, 'file:///E:/demo/backfill-workspace')

      const changed = await backfillAntigravityWorkspaces({
        adapters: [adapter],
        database,
        checkpoints,
        attribute: (items) => applyAttribution(database, items),
      })
      assert.equal(changed, true)

      const missingAfter = (
        database
          .prepare(
            `SELECT COUNT(*) AS cnt
             FROM usage_events e
             LEFT JOIN event_workspaces w
               ON w.tool_id = e.tool_id AND w.source_id = e.source_id AND w.event_key = e.event_key
             WHERE e.tool_id = 'antigravity' AND w.tool_id IS NULL`,
          )
          .get() as { cnt: number }
      ).cnt
      assert.equal(missingAfter, 0)

      const label = database
        .prepare(`SELECT label FROM event_workspaces WHERE tool_id = 'antigravity' LIMIT 1`)
        .get() as { label: string }
      assert.equal(label.label, 'E:\\demo\\backfill-workspace')
    } finally {
      database.close()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('reconcileSkippedAntigravityFile no-ops when companion db fingerprint unchanged', async () => {
  resetAntigravityWorkspaceBackfillCacheForTests()
  const root = mkdtempSync(path.join(tmpdir(), 'agy-workspace-skip-'))
  try {
    const cliRoot = path.join(root, 'cli')
    const convId = '33333333-3333-4333-8333-333333333333'
    const transcriptPath = path.join(cliRoot, 'brain', convId, '.system_generated', 'logs', 'transcript.jsonl')
    const dbFile = path.join(cliRoot, 'conversations', `${convId}.db`)
    mkdirSync(path.dirname(transcriptPath), { recursive: true })
    copyFileSync(fixturePath, transcriptPath)
    createCompanionDb(dbFile, 'file:///E:/demo/skip-workspace')

    const adapter = createAntigravityAdapter([{ kind: 'direct', path: cliRoot }])
    const parse = adapter.parseSessionFile!
    const attribute = (): void => {
      throw new Error('attribute should not run')
    }

    const ledgerPath = path.join(root, 'ledger.sqlite')
    const database = openTestLedgerDatabase(ledgerPath)
    try {
      await scanSessionFiles({
        adapters: [adapter],
        store: createSqliteEventStore(database, timeZone),
        checkpoints: createSqliteCheckpointStore(database),
        timeZone,
        parserVersion: sessionParserVersion,
        now: new Date('2026-12-09T09:00:00+08:00'),
        commit: (work) => database.transaction(work)(),
        attribute: (items) => applyAttribution(database, items),
      })

      const first = await reconcileSkippedAntigravityFile(database, parse, transcriptPath, attribute)
      assert.equal(first, false)

      const second = await reconcileSkippedAntigravityFile(database, parse, transcriptPath, attribute)
      assert.equal(second, false)
    } finally {
      database.close()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})