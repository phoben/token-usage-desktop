import assert from 'node:assert/strict'
import test from 'node:test'
import { grokEventsFromTurns, grokTurnsFromLine } from './parse'

const fixtureTurn = `{"method":"session/update","params":{"sessionId":"sess-1","update":{"sessionUpdate":"turn_completed","prompt_id":"prompt:abc","usage":{"inputTokens":1000,"outputTokens":200,"cachedReadTokens":800,"cacheCreationTokens":0,"modelUsage":{"grok-4.7":{"inputTokens":1000,"outputTokens":200,"cachedReadTokens":800,"cacheCreationTokens":0}}}}},"_meta":{"eventId":"evt-1","agentTimestampMs":1796106057777}}`

test('grok turn_completed maps cache split and stable event keys', () => {
  const turns = grokTurnsFromLine(fixtureTurn)
  assert.equal(turns === 'gap' || Array.isArray(turns), true)
  if (turns === 'gap') {
    throw new Error('fixture should parse')
  }
  assert.equal(turns.length, 1)
  const turn = turns[0]!
  assert.equal(turn.eventKey, 'evt-1:grok-4.7')
  assert.equal(turn.occurredAt, new Date(1796106057777).toISOString())
  const event = grokEventsFromTurns(turns, 'grok-sessions')[0]!
  assert.equal(event.toolId, 'grok')
  assert.equal(event.usage.uncachedInput.state, 'known')
  if (event.usage.uncachedInput.state === 'known') {
    assert.equal(event.usage.uncachedInput.value, 200)
  }
  assert.equal(event.usage.cacheRead.state, 'known')
  if (event.usage.cacheRead.state === 'known') {
    assert.equal(event.usage.cacheRead.value, 800)
  }
})

test('grok ignores non turn_completed lines', () => {
  assert.deepEqual(grokTurnsFromLine('{"params":{"update":{"sessionUpdate":"agent_message_chunk"}}}'), [])
})