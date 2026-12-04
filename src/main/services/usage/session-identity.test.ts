import assert from 'node:assert/strict'
import test from 'node:test'
import { claudeSessionFromLine, claudeUserTitleFromLine, codexSessionFromLine, codexUserTitleFromLine, resolveSessionStamp, sessionKey } from './session-identity'

test('a codex session stamp keeps the start time and drops the title', () => {
  const nativeId = '11111111-2222-4333-8444-555555555555'
  const line = JSON.stringify({
    type: 'session_meta',
    payload: {
      id: nativeId,
      session_id: nativeId,
      timestamp: '2026-12-04T04:47:00.000Z',
      cwd: 'D:/sample/workspace',
      title: 'prompt-body-should-stay-out',
    },
  })
  const stamp = codexSessionFromLine(line)
  assert.equal(stamp?.startedAt, '2026-12-04T04:47:00.000Z')
  assert.equal(stamp?.sessionKey, sessionKey('codex', nativeId))
  assert.equal(stamp?.sessionKey.includes(nativeId), false)
  assert.equal(JSON.stringify(stamp).includes('prompt-body-should-stay-out'), false)
  assert.equal(JSON.stringify(stamp).includes('D:/sample'), false)
})

test('a claude session stamp uses the session id and ignores the message', () => {
  const nativeId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
  const line = JSON.stringify({
    type: 'assistant',
    sessionId: nativeId,
    timestamp: '2026-12-04T01:00:00.000Z',
    message: { content: 'prompt-body-should-stay-out' },
  })
  const stamp = claudeSessionFromLine(line)
  assert.equal(stamp?.startedAt, '2026-12-04T01:00:00.000Z')
  assert.equal(stamp?.sessionKey, sessionKey('claude-code', nativeId))
  assert.equal(JSON.stringify(stamp).includes('prompt-body-should-stay-out'), false)
})

test('a file without a session id still groups by its own file name', () => {
  const stamp = resolveSessionStamp('codex', 'D:/sample/sessions/file-one.jsonl', null, '2026-12-04T01:02:00.000Z', null)
  assert.equal(stamp?.startedAt, '2026-12-04T01:02:00.000Z')
  assert.equal(stamp?.sessionKey, sessionKey('codex', 'file-one'))
  assert.equal(JSON.stringify(stamp).includes('D:/sample'), false)
})

test('the first user line becomes the session title and context wrappers are skipped', () => {
  const wrapped = JSON.stringify({
    type: 'response_item',
    payload: {
      type: 'message',
      role: 'user',
      content: [{ type: 'input_text', text: '<environment_context>\n<cwd>D:/sample</cwd>\n</environment_context>' }],
    },
  })
  const question = JSON.stringify({
    type: 'response_item',
    payload: {
      type: 'message',
      role: 'user',
      content: [{ type: 'input_text', text: `整理会话标题${'补充'.repeat(80)}` }],
    },
  })
  assert.equal(codexUserTitleFromLine(wrapped), null)
  const title = codexUserTitleFromLine(question)
  assert.equal(title?.startsWith('整理会话标题'), true)
  assert.equal(title?.endsWith('…'), true)
  assert.equal((title ?? '').length, 81)
  const claude = JSON.stringify({
    type: 'user',
    message: { role: 'user', content: '核对未归属会话' },
  })
  assert.equal(claudeUserTitleFromLine(claude), '核对未归属会话')
})
