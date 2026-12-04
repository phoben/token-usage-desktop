import assert from 'node:assert/strict'
import test from 'node:test'
import { shareLedgerView } from './share-ledger-view'
import type { LedgerRecord, LedgerView, UsageTotals } from './types'

test('an unchanged ledger view keeps the same row objects', () => {
  const child = row('workspace:app:one', 'one', totals(1))
  const parent = row('project:app', 'app', totals(1), [child])
  const first = view([parent])
  const again = shareLedgerView(first, view([row('project:app', 'app', totals(1), [row('workspace:app:one', 'one', totals(1))])]))
  assert.equal(again, first)
  assert.equal(again.records[0], parent)
  assert.equal(again.records[0]?.children?.[0], child)
})

test('a changed row keeps its unchanged sibling', () => {
  const kept = row('project:kept', 'kept', totals(2))
  const changed = row('project:changed', 'changed', totals(3))
  const first = view([kept, changed])
  const next = shareLedgerView(
    first,
    view([row('project:kept', 'kept', totals(2)), row('project:changed', 'changed', totals(4))]),
  )
  assert.notEqual(next, first)
  assert.equal(next.records[0], kept)
  assert.notEqual(next.records[1], changed)
  assert.equal(next.records[1]?.totals?.total, 4)
})

function view(records: LedgerRecord[]): LedgerView {
  return {
    records,
    totals: totals(records.reduce((sum, record) => sum + (record.totals?.total ?? 0), 0)),
    pendingInScope: false,
    ledgerTitle: '项目账本',
    firstColumnTitle: '仓库 / 工作区 / 工具 / 会话 / 模型',
    totalLabel: '当前范围总计',
    exclusionNote: null,
    reportMessage: null,
    emptyMessage: null,
  }
}

function row(key: string, name: string, amount: UsageTotals, children?: LedgerRecord[]): LedgerRecord {
  return {
    key,
    kind: children === undefined ? 'project' : 'project',
    name,
    detail: null,
    detailPlacement: 'block',
    toolIcon: null,
    paddingLeft: 20,
    totals: amount,
    ...(children === undefined ? {} : { children }),
  }
}

function totals(total: number): UsageTotals {
  return { input: total, output: 0, cache: 0, durationMs: 0, total }
}
