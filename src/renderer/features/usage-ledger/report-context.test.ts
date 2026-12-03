import assert from 'node:assert/strict'
import test from 'node:test'
import { retainReportContext } from './report-context'

test('a today view follows the new zone and keeps the filters', () => {
  const next = retainReportContext(
    {
      key: 'today',
      projectFilter: 'sample',
      toolFilter: 'codex',
      modelFilter: 'gpt-5',
      expandedKeys: ['project:sample'],
      startDay: '2026-12-02',
      endDay: '2026-12-02',
    },
    { now: new Date('2026-12-02T16:00:00.000Z'), timeZone: 'Asia/Shanghai' },
  )
  assert.equal(next.today, '2026-12-03')
  assert.equal(next.startDay, '2026-12-03')
  assert.equal(next.endDay, '2026-12-03')
  assert.equal(next.projectFilter, 'sample')
  assert.equal(next.toolFilter, 'codex')
  assert.equal(next.modelFilter, 'gpt-5')
  assert.deepEqual(next.expandedKeys, ['project:sample'])
})

test('a chosen historical day stays put when the zone changes', () => {
  const next = retainReportContext(
    {
      key: 'custom',
      projectFilter: 'sample',
      toolFilter: 'codex',
      modelFilter: 'all',
      expandedKeys: ['project:sample'],
      startDay: '2026-12-01',
      endDay: '2026-12-01',
    },
    { now: new Date('2026-12-02T16:00:00.000Z'), timeZone: 'UTC' },
  )
  assert.equal(next.startDay, '2026-12-01')
  assert.equal(next.endDay, '2026-12-01')
  assert.equal(next.today, '2026-12-02')
  assert.deepEqual(next.expandedKeys, ['project:sample'])
})
