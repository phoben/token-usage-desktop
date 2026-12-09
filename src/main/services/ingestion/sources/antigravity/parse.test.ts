import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { account } from '../../../usage/account'
import { metricValue } from '../../../usage/metric'
import {
  conversationContextFromTranscriptPath,
  defaultAntigravityRoots,
  listAntigravityTranscriptFiles,
  probeAntigravityRoots,
  resolveAntigravityRoots,
} from './paths'
import { antigravityEventKey, parseAntigravityTranscript } from './parse'

test('antigravity parses planner, checkpoint, error usage without subtracting cache_read', () => {
  const jsonl = [
    JSON.stringify({
      step_index: 0,
      source: 'USER_EXPLICIT',
      type: 'USER_INPUT',
      status: 'DONE',
      created_at: '2026-12-09T01:00:00Z',
      content: '<USER_REQUEST>\n请帮我检查导出数据\n</USER_REQUEST>',
    }),
    JSON.stringify({
      step_index: 1,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: '2026-12-09T01:00:05Z',
      model: 'gemini-pro-orchestrator-neon',
      input_tokens: 15203,
      cache_read_tokens: 0,
      output_tokens: 147,
    }),
    JSON.stringify({
      step_index: 2,
      source: 'MODEL',
      type: 'GENERIC',
      status: 'DONE',
      created_at: '2026-12-09T01:00:06Z',
      content: 'tool call wrapper',
    }),
    JSON.stringify({
      step_index: 3,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: '2026-12-09T01:00:12Z',
      model: 'gemini-4-neon-high',
      input_tokens: 7111,
      cache_read_tokens: 15204,
      output_tokens: 228,
    }),
    JSON.stringify({
      step_index: 4,
      source: 'SYSTEM',
      type: 'CHECKPOINT',
      status: 'DONE',
      created_at: '2026-12-09T01:00:20Z',
      input_tokens: 4104,
      cache_read_tokens: 511505,
      output_tokens: 8781,
    }),
    JSON.stringify({
      step_index: 5,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'ERROR',
      created_at: '2026-12-09T01:00:30Z',
      model: 'gemini-4-neon-high',
      input_tokens: 100,
      cache_read_tokens: 50,
      output_tokens: 12,
    }),
  ].join('\n')

  const parsed = parseAntigravityTranscript(jsonl, 'conv-sample-1')
  assert.equal(parsed.gaps, 0)
  assert.equal(parsed.events.length, 4)
  assert.equal(parsed.firstUserTitle, '请帮我检查导出数据')
  assert.equal(parsed.firstTimestamp, '2026-12-09T01:00:00.000Z')

  const second = parsed.events[1]
  assert.ok(second !== undefined)
  assert.equal(second.toolId, 'antigravity')
  assert.equal(second.model, 'gemini-4-neon-high')
  assert.equal(metricValue(second.usage.uncachedInput), 7111)
  assert.equal(metricValue(second.usage.cacheRead), 15204)
  assert.equal(second.usage.cacheWrite.state, 'unsupported')
  assert.equal(metricValue(second.usage.output), 228)
  const booked = account(second.usage)
  assert.equal(metricValue(booked.input), 7111 + 15204)
  assert.equal(metricValue(booked.total), 7111 + 15204 + 228)

  const checkpoint = parsed.events[2]
  assert.ok(checkpoint !== undefined)
  assert.equal(checkpoint.model, null)
  assert.equal(metricValue(checkpoint.usage.uncachedInput), 4104)
  assert.equal(metricValue(checkpoint.usage.cacheRead), 511505)
})

test('antigravity handles optional cache_write, duplicate step revisions, and malformed rows', () => {
  const longPrompt = 'a'.repeat(85)
  const jsonl = [
    JSON.stringify({
      step_index: 0,
      source: 'USER_EXPLICIT',
      type: 'USER_INPUT',
      created_at: '2026-12-09T02:00:00Z',
      content: '<environment_context>\nignored\n</environment_context>',
    }),
    JSON.stringify({
      step_index: 1,
      source: 'USER_EXPLICIT',
      type: 'USER_INPUT',
      created_at: '2026-12-09T02:00:01Z',
      content: `<USER_REQUEST>\n${longPrompt}\n</USER_REQUEST>`,
    }),
    '{"broken": "input_tokens"',
    JSON.stringify({
      step_index: 1,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      created_at: 'not-a-date',
      input_tokens: 10,
      output_tokens: 5,
    }),
    JSON.stringify({
      step_index: 2,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      created_at: '2026-12-09T02:00:05Z',
      model: 'gemini-4-neon-high',
      input_tokens: -1,
      output_tokens: 5,
    }),
    JSON.stringify({
      step_index: 3,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      created_at: '2026-12-09T02:00:10Z',
      model: 'gemini-4-neon-high',
      input_tokens: 20,
      cache_read_tokens: 10,
      cache_write_tokens: 5,
      output_tokens: 4,
    }),
    JSON.stringify({
      step_index: 3,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      created_at: '2026-12-09T02:00:11Z',
      model: 'gemini-4-neon-high',
      input_tokens: 25,
      cache_read_tokens: 10,
      cache_write_tokens: 5,
      output_tokens: 9,
    }),
  ].join('\n')

  const parsed = parseAntigravityTranscript(jsonl, 'conv-sample-2')
  assert.equal(parsed.gaps, 3)
  assert.equal(parsed.events.length, 1)
  assert.equal(parsed.firstUserTitle, `${'a'.repeat(80)}…`)
  const event = parsed.events[0]
  assert.ok(event !== undefined)
  assert.equal(event.eventKey, antigravityEventKey('conv-sample-2', 3))
  assert.equal(event.eventKey.includes('conv-sample-2'), false)
  assert.equal(event.revision, 2)
  assert.equal(metricValue(event.usage.cacheWrite), 5)
  assert.equal(metricValue(event.usage.output), 9)
})

test('antigravity discovers and lists transcripts across direct, container, and env override roots', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'ledger-agy-paths-'))
  try {
    const cliRoot = path.join(root, '.gemini', 'antigravity-cli')
    const orcaContainer = path.join(root, 'appdata', 'orca', 'agy-sessions')
    const appRoot = path.join(root, '.gemini', 'antigravity')

    assert.equal(probeAntigravityRoots(defaultAntigravityRoots(root, path.join(root, 'appdata'))), 'not-found')

    const blockedPath = path.join(root, 'not-a-dir')
    writeFileSync(blockedPath, 'x', 'utf8')
    assert.equal(probeAntigravityRoots([{ kind: 'direct', path: blockedPath }]), 'denied')

    const cliTranscript = path.join(cliRoot, 'brain', 'cid-1', '.system_generated', 'logs', 'transcript.jsonl')
    const orcaTranscript = path.join(orcaContainer, 'hash-a', 'brain', 'cid-2', '.system_generated', 'logs', 'transcript.jsonl')
    const appEmpty = path.join(appRoot, 'brain', 'cid-3', '.system_generated', 'logs', 'transcript.jsonl')
    mkdirSync(path.dirname(cliTranscript), { recursive: true })
    mkdirSync(path.dirname(orcaTranscript), { recursive: true })
    mkdirSync(path.dirname(appEmpty), { recursive: true })
    writeFileSync(cliTranscript, '{"a":1}\n', 'utf8')
    writeFileSync(orcaTranscript, '{"b":2}\n', 'utf8')
    writeFileSync(appEmpty, '', 'utf8')

    const roots = defaultAntigravityRoots(root, path.join(root, 'appdata'))
    assert.equal(probeAntigravityRoots(roots), 'readable')
    const listed = listAntigravityTranscriptFiles(roots)
    assert.equal(listed.length, 2)
    assert.equal(listed.some((f) => f.path === path.resolve(cliTranscript)), true)
    assert.equal(listed.some((f) => f.path === path.resolve(orcaTranscript)), true)

    const ctx = conversationContextFromTranscriptPath(orcaTranscript)
    assert.equal(ctx.conversationId, 'cid-2')
    assert.equal(ctx.companionDbPath, path.join(orcaContainer, 'hash-a', 'conversations', 'cid-2.db'))

    const overrideRoots = resolveAntigravityRoots(`${cliRoot}${path.delimiter}${appRoot}`, root, path.join(root, 'appdata'))
    assert.equal(overrideRoots.length, 2)
    const overrideFiles = listAntigravityTranscriptFiles(overrideRoots)
    assert.deepEqual(
      overrideFiles.map((f) => f.path),
      [path.resolve(cliTranscript)],
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
