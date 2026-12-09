import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import Database from 'better-sqlite3'
import { metricValue } from '../../../usage/metric'
import { sessionKey } from '../../../usage/session-identity'
import { extractAntigravityTurnDurations } from './duration'
import { readAntigravityDbSnapshot } from './meta-db'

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

function encodeTimestamp(ms: number): Uint8Array {
  const sec = Math.floor(ms / 1000)
  const nanos = (ms % 1000) * 1_000_000
  return Buffer.concat([encodeVarintField(1, sec), encodeVarintField(2, nanos)])
}

function encodeStepMeta(createdMs: number, completedMs: number | null, fallbackField: 7 | 8 | 32 = 8): Uint8Array {
  const parts: Uint8Array[] = [encodeBytesField(1, encodeTimestamp(createdMs))]
  if (completedMs !== null) {
    parts.push(encodeBytesField(fallbackField, encodeTimestamp(completedMs)))
  }
  return Buffer.concat(parts)
}

test('derives turn durations from step timestamps across multi-turn and subagent sessions', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'ledger-agy-dur-'))
  try {
    const dbPath = path.join(root, 'conv.db')
    const db = new Database(dbPath)
    db.exec(
      'CREATE TABLE trajectory_metadata_blob (id TEXT PRIMARY KEY, data BLOB);' +
        'CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, metadata BLOB);',
    )

    const base = Date.parse('2026-12-09T04:00:00.000Z')
    // Turn 1 (idx 0..2): single model gemini-4-neon-high, span = 12_500ms
    db.prepare('INSERT INTO steps (idx, step_type, metadata) VALUES (?, ?, ?)').run(
      0,
      14,
      encodeStepMeta(base, null),
    )
    db.prepare('INSERT INTO steps (idx, step_type, metadata) VALUES (?, ?, ?)').run(
      1,
      15,
      encodeStepMeta(base + 1_000, base + 5_000),
    )
    db.prepare('INSERT INTO steps (idx, step_type, metadata) VALUES (?, ?, ?)').run(
      2,
      132,
      encodeStepMeta(base + 5_000, base + 12_500),
    )
    // Turn 2 (idx 3..5): mixed models + fallback field 7 timestamp, span = 8_000ms
    db.prepare('INSERT INTO steps (idx, step_type, metadata) VALUES (?, ?, ?)').run(
      3,
      14,
      encodeStepMeta(base + 20_000, null),
    )
    db.prepare('INSERT INTO steps (idx, step_type, metadata) VALUES (?, ?, ?)').run(
      4,
      15,
      encodeStepMeta(base + 20_500, base + 24_000),
    )
    db.prepare('INSERT INTO steps (idx, step_type, metadata) VALUES (?, ?, ?)').run(
      5,
      23,
      encodeStepMeta(base + 24_000, base + 28_000, 7),
    )
    // Turn 3 (idx 6): unanswered USER_INPUT with no model step -> skipped
    db.prepare('INSERT INTO steps (idx, step_type, metadata) VALUES (?, ?, ?)').run(
      6,
      14,
      encodeStepMeta(base + 30_000, null),
    )
    db.close()

    const snapshot = readAntigravityDbSnapshot(dbPath)
    assert.ok(snapshot !== null)
    const skey = sessionKey('antigravity', 'conv-turns')
    const durations = extractAntigravityTurnDurations({
      conversationId: 'conv-turns',
      sessionKey: skey,
      sourceId: 'antigravity-sessions',
      stepTimings: snapshot.stepTimings,
      stepModels: new Map([
        [1, 'gemini-4-neon-high'],
        [4, 'gemini-4-neon-high'],
        [5, 'gemini-pro-orchestrator-neon'],
      ]),
      usageStepIndices: new Set([1, 4, 5]),
      fallbackEndedAt: '2026-12-09T04:00:05.000Z',
    })

    assert.equal(durations.length, 2)
    const firstDuration = durations[0]
    const secondDuration = durations[1]
    assert.ok(firstDuration !== undefined)
    assert.ok(secondDuration !== undefined)
    assert.equal(metricValue(firstDuration.duration), 12_500)
    assert.equal(firstDuration.model, 'gemini-4-neon-high')
    assert.equal(firstDuration.endedAt, new Date(base + 12_500).toISOString())
    assert.equal(metricValue(secondDuration.duration), 8_000)
    assert.equal(secondDuration.model, null)
    assert.equal(secondDuration.endedAt, new Date(base + 28_000).toISOString())
    assert.notEqual(firstDuration.turnKey, secondDuration.turnKey)

    // Subagent session without USER_INPUT collapses into one turn
    const subDurations = extractAntigravityTurnDurations({
      conversationId: 'conv-subagent',
      sessionKey: sessionKey('antigravity', 'conv-subagent'),
      sourceId: 'antigravity-sessions',
      stepTimings: [
        { idx: 0, stepType: 15, createdMs: base, completedMs: base + 3_000 },
        { idx: 1, stepType: 132, createdMs: base + 3_000, completedMs: base + 7_200 },
      ],
      stepModels: new Map([[0, 'gemini-flash-worker-agy']]),
      usageStepIndices: new Set([0]),
      fallbackEndedAt: '2026-12-09T04:00:03.000Z',
    })
    assert.equal(subDurations.length, 1)
    const subFirst = subDurations[0]
    assert.ok(subFirst !== undefined)
    assert.equal(metricValue(subFirst.duration), 7_200)
    assert.equal(subFirst.model, 'gemini-flash-worker-agy')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('emits unknownMetric fallback when companion db is missing but usage events exist', () => {
  const durations = extractAntigravityTurnDurations({
    conversationId: 'conv-no-db',
    sessionKey: sessionKey('antigravity', 'conv-no-db'),
    sourceId: 'antigravity-sessions',
    stepTimings: [],
    stepModels: new Map([[1, 'gemini-4-neon-high']]),
    usageStepIndices: new Set([1]),
    fallbackEndedAt: '2026-12-09T04:00:05.000Z',
  })
  assert.equal(durations.length, 1)
  assert.equal(durations[0]?.duration.state, 'unknown')
  assert.equal(durations[0]?.endedAt, '2026-12-09T04:00:05.000Z')
})
