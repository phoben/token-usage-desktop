import assert from 'node:assert/strict'
import test from 'node:test'
import { createClaudeDurationParser } from './duration'
import { sessionKey } from '../../../usage/session-identity'

test('claude duration reads turn_duration and can mark unknown fallback', () => {
  const parser = createClaudeDurationParser('claude-sessions')
  const nativeSession = 'claude-session-1'
  parser.push(
    JSON.stringify({
      type: 'system',
      subtype: 'turn_duration',
      timestamp: '2026-12-03T02:00:00.000Z',
      sessionId: nativeSession,
      uuid: 'turn-uuid-1',
      durationMs: 3100,
    }),
  )
  const withDuration = parser.finish({ hasUsageEvents: true, fallbackEndedAt: '2026-12-03T01:00:00.000Z' })
  assert.equal(withDuration.length, 1)
  assert.equal(withDuration[0]?.duration.state, 'known')
  if (withDuration[0]?.duration.state === 'known') {
    assert.equal(withDuration[0].duration.value, 3100)
  }
  assert.equal(withDuration[0]?.sessionKey, sessionKey('claude-code', nativeSession))

  const fallback = createClaudeDurationParser('claude-sessions')
  fallback.push(JSON.stringify({ type: 'assistant', sessionId: nativeSession, timestamp: '2026-12-03T01:00:00.000Z' }))
  const missing = fallback.finish({ hasUsageEvents: true, fallbackEndedAt: '2026-12-03T01:00:00.000Z' })
  assert.equal(missing.length, 1)
  assert.equal(missing[0]?.duration.state, 'unknown')
})
