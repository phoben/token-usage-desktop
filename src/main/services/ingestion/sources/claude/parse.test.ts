import assert from 'node:assert/strict'
import test from 'node:test'
import { account } from '../../../usage/account'
import { applyEvents } from '../../../usage/apply'
import { createMemoryEventStore } from '../../../usage/memory-store'
import { metricValue } from '../../../usage/metric'
import { digest, parseClaudeTranscript } from './parse'

const sourceId = 'claude-sessions'

test('assistant usage keeps cache, input, and output apart and ignores the result rollup', () => {
  const parsed = parseClaudeTranscript(
    [
      assistant('msg-local-1', '2026-12-03T01:00:00.000Z', { input: 10, cacheRead: 4, cacheWrite: 6, output: 3 }),
      `{"type":"result","usage":{"input_tokens":10,"cache_read_input_tokens":4,"cache_creation_input_tokens":6,"output_tokens":3},"result":"prompt-body-should-stay-out"}`,
      assistant('msg-local-1', '2026-12-03T01:00:02.000Z', { input: 10, cacheRead: 4, cacheWrite: 6, output: 5 }),
    ].join('\n'),
    sourceId,
  )
  assert.equal(parsed.events.length, 1)
  assert.equal(parsed.ignoredRollups, 1)
  assert.equal(parsed.gaps, 0)
  const event = parsed.events[0]
  assert.ok(event !== undefined)
  assert.equal(event.eventKey, digest('msg-local-1'))
  assert.equal(event.revision, 2)
  assert.equal(event.model, 'claude-sonnet-4-5')
  const booked = account(event.usage)
  assert.equal(metricValue(booked.input), 20)
  assert.equal(metricValue(booked.cache), 4)
  assert.equal(metricValue(booked.output), 5)
  assert.equal(metricValue(booked.total), 25)
  const serialized = JSON.stringify(parsed.events)
  assert.equal(serialized.includes('prompt-body-should-stay-out'), false)
  assert.equal(serialized.includes('msg-local-1'), false)
  assert.equal(serialized.includes('secret'), false)

  const store = createMemoryEventStore()
  const first = applyEvents(store, parsed.events)
  const second = applyEvents(store, parsed.events)
  assert.equal(first.inserted, 1)
  assert.equal(second.inserted, 0)
  assert.equal(second.replaced, 0)
  assert.equal(second.ignored, 1)
})

test('a missing cache field stays unsupported instead of becoming zero', () => {
  const parsed = parseClaudeTranscript(
    `{"type":"assistant","timestamp":"2026-12-03T01:00:00.000Z","cwd":"C:/secret/workspace","message":{"id":"msg-local-2","model":"claude-sonnet-4-5","content":"prompt-body-should-stay-out","usage":{"input_tokens":10,"cache_read_input_tokens":4,"output_tokens":3}}}`,
    sourceId,
  )
  assert.equal(parsed.events.length, 1)
  const usage = parsed.events[0]?.usage
  assert.ok(usage !== undefined)
  assert.equal(usage.cacheWrite.state, 'unsupported')
  const booked = account(usage)
  assert.equal(metricValue(booked.input), 14)
  assert.equal(metricValue(booked.cache), 4)
  assert.equal(JSON.stringify(parsed.events).includes('secret'), false)
})

test('a broken usage line is a gap and does not enter the ledger', () => {
  const parsed = parseClaudeTranscript(
    '{"type":"assistant","timestamp":"2026-12-03T01:00:00.000Z","message":{"id":"msg-local-3","usage":{"input_tokens":"bad","output_tokens":1}}}',
    sourceId,
  )
  assert.equal(parsed.events.length, 0)
  assert.equal(parsed.gaps, 1)
})

function assistant(
  id: string,
  timestamp: string,
  usage: { input: number; cacheRead: number; cacheWrite: number; output: number },
): string {
  return JSON.stringify({
    type: 'assistant',
    timestamp,
    cwd: 'C:/secret/workspace',
    message: {
      id,
      model: 'claude-sonnet-4-5',
      content: 'prompt-body-should-stay-out',
      usage: {
        input_tokens: usage.input,
        cache_read_input_tokens: usage.cacheRead,
        cache_creation_input_tokens: usage.cacheWrite,
        output_tokens: usage.output,
      },
    },
  })
}
