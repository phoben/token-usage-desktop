import assert from 'node:assert/strict'
import test from 'node:test'
import { isToolSourceStatus, isToolSourceStatusList } from './source-status'

test('isToolSourceStatus accepts optional string accountingNote and rejects non-string values', () => {
  const validWithoutNote = {
    toolId: 'codex',
    displayName: 'Codex',
    iconKey: 'codex',
    label: '来源已扫描',
    detail: '可读来源已扫描',
    tone: 'good',
  }
  const validWithNote = {
    ...validWithoutNote,
    accountingNote: 'Token 取自本地 token_usage_record',
  }
  assert.equal(isToolSourceStatus(validWithoutNote), true)
  assert.equal(isToolSourceStatus(validWithNote), true)
  assert.equal(isToolSourceStatusList([validWithoutNote, validWithNote]), true)

  assert.equal(isToolSourceStatus({ ...validWithoutNote, accountingNote: 123 }), false)
  assert.equal(isToolSourceStatus({ ...validWithoutNote, accountingNote: null }), false)
  assert.equal(isToolSourceStatusList([validWithNote, { ...validWithoutNote, accountingNote: {} }]), false)
})
