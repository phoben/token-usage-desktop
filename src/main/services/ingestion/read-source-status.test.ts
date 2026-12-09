import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createMemoryCheckpointStore } from './source-file-store'
import type { Discovery, ListedSessionFile, ReadBatch, SourceAdapter } from './types'
import { readToolSourceStatuses } from './read-source-status'
import { sessionPathHash } from './session-scan'

test('a readable source with pending files reports backfilling', () => {
  const file: ListedSessionFile = { path: 'D:/logs/one.jsonl', size: 12, mtimeMs: 100 }
  const adapter = stubAdapter('codex', 'Codex', 'readable', [file])
  const statuses = readToolSourceStatuses([adapter], createMemoryCheckpointStore())
  assert.equal(statuses[0]?.label, '历史回填中')
  assert.equal(statuses[0]?.tone, 'warn')
})

test('a scanned source reports ready', () => {
  const file: ListedSessionFile = { path: 'D:/logs/one.jsonl', size: 12, mtimeMs: 100 }
  const adapter = stubAdapter('codex', 'Codex', 'readable', [file])
  const checkpoints = createMemoryCheckpointStore()
  checkpoints.save({
    toolId: 'codex',
    pathHash: sessionPathHash(file.path),
    size: file.size,
    mtimeMs: file.mtimeMs,
    parserVersion: 2,
    complete: true,
  })
  const statuses = readToolSourceStatuses([adapter], checkpoints, { parserVersion: 2 })
  assert.equal(statuses[0]?.label, '来源已扫描')
  assert.equal(statuses[0]?.tone, 'good')
})

test('a missing source reports not-found', () => {
  const adapter = stubAdapter('claude-code', 'Claude Code', 'not-found', [])
  const statuses = readToolSourceStatuses([adapter], createMemoryCheckpointStore())
  assert.equal(statuses[0]?.label, '未找到来源')
  assert.equal(statuses[0]?.tone, 'muted')
})

test('excluded directories are not counted as pending backfill', () => {
  const home = path.join(tmpdir(), `ledger-source-status-${Date.now()}`)
  const filePath = path.join(home, 'skip.jsonl')
  mkdirSync(home, { recursive: true })
  writeFileSync(filePath, '{"line":1}\n', 'utf8')
  const file: ListedSessionFile = { path: filePath, size: 12, mtimeMs: 100 }
  const adapter = stubAdapter('codex', 'Codex', 'readable', [file])
  const statuses = readToolSourceStatuses([adapter], createMemoryCheckpointStore(), { excludedDirectories: [home] })
  assert.equal(statuses[0]?.label, '来源可读')
  assert.equal(statuses[0]?.accountingNote, undefined)
})

test('descriptor accountingNote is forwarded onto ToolSourceStatus', () => {
  const note = '按会话步级起止时间差推算耗时'
  const adapter = stubAdapter('antigravity', 'Antigravity', 'not-found', [], note)
  const statuses = readToolSourceStatuses([adapter], createMemoryCheckpointStore())
  assert.equal(statuses[0]?.accountingNote, note)
})

function stubAdapter(
  toolId: string,
  displayName: string,
  readability: Discovery['readability'],
  files: readonly ListedSessionFile[],
  accountingNote?: string,
): SourceAdapter {
  return {
    descriptor: {
      toolId,
      displayName,
      iconKey: toolId,
      platforms: ['win32'],
      durationCapability: 'recorded-turn',
      ...(accountingNote === undefined ? {} : { accountingNote }),
    },
    discover(): readonly Discovery[] {
      return [
        {
          sourceId: `${toolId}-sessions`,
          readability,
          version: null,
          diagnostic: readability === 'not-found' ? '没有找到会话目录' : '',
        },
      ]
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