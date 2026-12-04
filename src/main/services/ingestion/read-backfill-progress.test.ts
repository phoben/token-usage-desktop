import assert from 'node:assert/strict'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { nextEmitAt } from './emit-budget'
import { readBackfillProgress } from './read-backfill-progress'
import { sessionPathHash } from './session-scan'
import { createMemoryCheckpointStore } from './source-file-store'
import type { Discovery, ListedSessionFile, ReadBatch, SourceAdapter } from './types'

const now = new Date('2026-12-04T04:00:00.000Z')
const historyMs = now.getTime() - 48 * 60 * 60 * 1000

test('backfill progress counts today and older files separately', async () => {
  const todayFile = file('D:/logs/today.jsonl', 10, now.getTime())
  const olderFile = file('D:/logs/older.jsonl', 20, historyMs)
  const checkpoints = createMemoryCheckpointStore()
  checkpoints.save({
    toolId: 'codex',
    pathHash: sessionPathHash(todayFile.path),
    size: todayFile.size,
    mtimeMs: todayFile.mtimeMs,
    parserVersion: 3,
    complete: true,
  })
  const progress = await readBackfillProgress([stub('codex', 'Codex', 'readable', [todayFile, olderFile])], checkpoints, {
    timeZone: 'Asia/Shanghai',
    now,
    parserVersion: 3,
  })
  assert.equal(progress.waveId, '3')
  assert.equal(progress.tools.length, 1)
  assert.deepEqual(progress.tools[0], {
    toolId: 'codex',
    displayName: 'Codex',
    iconKey: 'codex',
    todayIndexed: 1,
    todayTotal: 1,
    historyIndexed: 0,
    historyTotal: 1,
  })
  assert.equal(JSON.stringify(progress).includes('D:/logs'), false)
})

test('a parser version change makes indexed files pending again', async () => {
  const todayFile = file('D:/logs/today.jsonl', 10, now.getTime())
  const checkpoints = createMemoryCheckpointStore()
  checkpoints.save({
    toolId: 'codex',
    pathHash: sessionPathHash(todayFile.path),
    size: todayFile.size,
    mtimeMs: todayFile.mtimeMs,
    parserVersion: 2,
    complete: true,
  })
  const progress = await readBackfillProgress([stub('codex', 'Codex', 'readable', [todayFile])], checkpoints, {
    timeZone: 'Asia/Shanghai',
    now,
    parserVersion: 3,
  })
  assert.equal(progress.tools[0]?.todayIndexed, 0)
  assert.equal(progress.tools[0]?.todayTotal, 1)
})

test('excluded directories and missing sources stay out of the banner', async () => {
  const home = path.join(tmpdir(), `ledger-backfill-${Date.now()}`)
  mkdirSync(home, { recursive: true })
  const filePath = path.join(home, 'skip.jsonl')
  writeFileSync(filePath, '{}\n', 'utf8')
  const skipped = file(filePath, 2, now.getTime())
  const progress = await readBackfillProgress(
    [stub('codex', 'Codex', 'readable', [skipped]), stub('claude-code', 'Claude Code', 'not-found', [])],
    createMemoryCheckpointStore(),
    { timeZone: 'Asia/Shanghai', now, parserVersion: 3, excludedDirectories: [home] },
  )
  assert.deepEqual(progress.tools, [])
})

test('excluded workspace evidence keeps session files out of backfill totals', async () => {
  const home = path.join(tmpdir(), `ledger-backfill-evidence-${Date.now()}`)
  const sessions = path.join(home, 'sessions')
  mkdirSync(sessions, { recursive: true })
  const workspace = path.join(home, 'workspace')
  mkdirSync(workspace, { recursive: true })
  const filePath = path.join(sessions, 'one.jsonl')
  writeFileSync(
    filePath,
    `${JSON.stringify({ type: 'session_meta', payload: { cwd: workspace } })}\n`,
    'utf8',
  )
  const progress = await readBackfillProgress(
    [stub('codex', 'Codex', 'readable', [file(filePath, 40, now.getTime())])],
    createMemoryCheckpointStore(),
    { timeZone: 'Asia/Shanghai', now, parserVersion: 3, excludedDirectories: [workspace] },
  )
  assert.deepEqual(progress.tools, [])
  rmSync(home, { recursive: true, force: true })
})

test('emit budget allows the first send and then waits', () => {
  assert.equal(nextEmitAt(0, 1_000, 300), 1_000)
  assert.equal(nextEmitAt(1_000, 1_200, 300), null)
  assert.equal(nextEmitAt(1_000, 1_300, 300), 1_300)
})

function file(filePath: string, size: number, mtimeMs: number): ListedSessionFile {
  return { path: filePath, size, mtimeMs }
}

function stub(toolId: string, displayName: string, readability: Discovery['readability'], files: readonly ListedSessionFile[]): SourceAdapter {
  return {
    descriptor: {
      toolId,
      displayName,
      iconKey: toolId,
      platforms: ['win32'],
      durationCapability: 'recorded-turn',
    },
    discover(): readonly Discovery[] {
      return [{ sourceId: `${toolId}-sessions`, readability, version: null, diagnostic: '' }]
    },
    readBatch(): ReadBatch {
      return { events: [], cursor: null, done: true }
    },
    listSessionFiles() {
      return files
    },
    async parseSessionFile() {
      return { events: [], evidence: [] }
    },
  }
}
