import assert from 'node:assert/strict'
import test from 'node:test'
import { createCodexDurationParser } from './duration'
import { sessionKey } from '../../../usage/session-identity'

test('codex duration uses duration_ms and skips nested turns', () => {
  const parser = createCodexDurationParser('codex-sessions')
  const nativeSession = 'sess-1'
  parser.push(JSON.stringify({ type: 'session_meta', timestamp: '2026-12-03T00:00:00.000Z', payload: { id: nativeSession } }))
  parser.push(
    JSON.stringify({
      type: 'turn_context',
      timestamp: '2026-12-03T01:00:00.000Z',
      payload: { turn_id: 'turn-a', model: 'gpt-5' },
    }),
  )
  parser.push(
    JSON.stringify({
      type: 'event_msg',
      timestamp: '2026-12-03T01:01:00.000Z',
      payload: { type: 'task_complete', turn_id: 'turn-a', duration_ms: 4200 },
    }),
  )
  parser.push(
    JSON.stringify({
      type: 'event_msg',
      timestamp: '2026-12-03T01:02:00.000Z',
      payload: { type: 'task_complete', turn_id: 'turn-child', root_turn_id: 'turn-a', duration_ms: 900 },
    }),
  )
  const key = sessionKey('codex', nativeSession)
  const records = parser.finish(key)
  assert.equal(records.length, 1)
  assert.equal(records[0]?.duration.state, 'known')
  if (records[0]?.duration.state === 'known') {
    assert.equal(records[0].duration.value, 4200)
  }
})
