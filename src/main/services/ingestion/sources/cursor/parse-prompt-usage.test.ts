import assert from 'node:assert/strict'
import test from 'node:test'
import { decodePromptMessage, promptUsageFromMessages, promptUsageToEvents } from './parse-prompt-usage'

test('assistant usage in prompt JSON maps to canonical events', () => {
  const user = JSON.stringify({
    role: 'user',
    content: 'hello',
    providerOptions: { cursor: { requestId: 'req-001' } },
  })
  const assistant = JSON.stringify({
    role: 'assistant',
    model: 'claude-sonnet-4-5',
    usage: { input_tokens: 100, cache_read_input_tokens: 40, cache_creation_input_tokens: 5, output_tokens: 12 },
  })
  const messages = [decodePromptMessage(user), decodePromptMessage(assistant)].filter((row) => row !== null)
  const parsed = promptUsageFromMessages(messages, [1_700_000_000_000], null, null)
  assert.equal(parsed.turns.length, 1)
  assert.equal(parsed.turns[0]?.uncachedInput, 60)
  assert.equal(parsed.turns[0]?.cacheRead, 40)
  assert.equal(parsed.turns[0]?.cacheWrite, 5)
  const events = promptUsageToEvents(parsed.turns)
  assert.equal(events[0]?.eventKey, 'req-001:claude-sonnet-4-5')
  assert.equal(events[0]?.usage.uncachedInput.state, 'known')
  if (events[0]?.usage.uncachedInput.state === 'known') {
    assert.equal(events[0].usage.uncachedInput.value, 60)
  }
})

test('fixture snippets in tool results are ignored', () => {
  const assistant = JSON.stringify({
    role: 'assistant',
    model: 'example-model',
    usage: { input_tokens: 10, output_tokens: 3 },
    content: 'prompt-body-should-stay-out',
  })
  const message = decodePromptMessage(assistant)
  assert.ok(message?.isFixture)
  const parsed = promptUsageFromMessages(message === null ? [] : [message], [1_700_000_000_000], null, null)
  assert.equal(parsed.turns.length, 0)
})