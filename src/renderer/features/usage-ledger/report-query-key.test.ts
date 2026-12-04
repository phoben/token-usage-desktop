import assert from 'node:assert/strict'
import test from 'node:test'
import type { ReportQuery } from '@shared/contracts/usage-report'
import { reportQueryKey } from './report-query-key'

const base: ReportQuery = {
  projectId: null,
  groupId: null,
  toolId: null,
  model: null,
  startDay: '2026-12-01',
  endDay: '2026-12-07',
  today: '2026-12-07',
  timeZone: 'Asia/Shanghai',
}

test('reportQueryKey tracks date range and scope used by report refresh', () => {
  assert.equal(reportQueryKey(base), '2026-12-01|2026-12-07|-|-')
  assert.notEqual(reportQueryKey(base), reportQueryKey({ ...base, endDay: '2026-12-05' }))
  assert.notEqual(reportQueryKey(base), reportQueryKey({ ...base, projectId: 'aoy' }))
  assert.notEqual(reportQueryKey(base), reportQueryKey({ ...base, groupId: 'default' }))
})