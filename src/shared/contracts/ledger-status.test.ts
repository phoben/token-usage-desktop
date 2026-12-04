import test from 'node:test'
import assert from 'node:assert/strict'
import type { BackfillProgress } from './backfill-progress'
import { deriveLedgerStatus } from './ledger-status'

const pendingBackfill: BackfillProgress = {
  waveId: 'w1',
  tools: [
    {
      toolId: 'codex',
      displayName: 'Codex',
      iconKey: 'codex',
      todayIndexed: 1,
      todayTotal: 1,
      historyIndexed: 2,
      historyTotal: 10,
    },
  ],
}

test('deriveLedgerStatus prefers active scan over backfill', () => {
  const status = deriveLedgerStatus({
    activity: 'scanning',
    backfill: pendingBackfill,
    reading: false,
  })
  assert.equal(status.label, '正在扫描')
  assert.equal(status.busy, true)
})

test('deriveLedgerStatus shows backfill while idle ingestion catches up', () => {
  const status = deriveLedgerStatus({
    activity: 'idle',
    backfill: pendingBackfill,
    reading: false,
  })
  assert.match(status.label, /正在建立账本/)
  assert.equal(status.busy, true)
})

test('deriveLedgerStatus prefers reading over backfill', () => {
  const status = deriveLedgerStatus({
    activity: 'idle',
    backfill: pendingBackfill,
    reading: true,
  })
  assert.equal(status.label, '正在读取账本')
  assert.equal(status.busy, true)
})

test('deriveLedgerStatus is ready only when idle with no pending backfill', () => {
  const done: BackfillProgress = {
    ...pendingBackfill,
    tools: pendingBackfill.tools.map((tool) => ({ ...tool, historyIndexed: tool.historyTotal })),
  }
  const status = deriveLedgerStatus({
    activity: 'idle',
    backfill: done,
    reading: false,
  })
  assert.equal(status.label, '已是最新')
  assert.equal(status.busy, false)
})