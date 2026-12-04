import assert from 'node:assert/strict'
import test from 'node:test'
import { buildLedger, projectTodayTotal } from './build-ledger'
import { cloneSampleProjects } from './sample-data'

test('a date without the sample day stays missing instead of zero', () => {
  const ledger = buildLedger({
    projects: cloneSampleProjects(),
    projectFilter: 'all',
    toolFilter: 'all',
    modelFilter: 'all',
    hasSample: false,
  })

  assert.equal(ledger.totals, null)
  assert.deepEqual(ledger.records, [])
  assert.equal(ledger.reportMessage, '所选日期尚无已采集记录；历史来源仍可能在回填。')
  assert.equal(ledger.emptyMessage, '当前日期尚无已采集的工作区记录。')
})

test('all projects keep unassigned usage inside the total', () => {
  const projects = cloneSampleProjects()
  const ledger = buildLedger({
    projects,
    projectFilter: 'all',
    toolFilter: 'all',
    modelFilter: 'all',
    hasSample: true,
  })

  assert.equal(ledger.totalLabel, '当前范围总计（含待归属）')
  assert.ok(ledger.totals !== null)
  assert.equal(ledger.totals.input, 446_200)
  assert.equal(ledger.totals.output, 89_600)
  assert.equal(ledger.totals.cache, 283_000)
  assert.equal(ledger.totals.total, 535_800)
  assert.equal(projectTodayTotal(projects, 'all'), 535_800)
  assert.equal(
    ledger.records.some((record) => record.name === '待归属'),
    false,
  )
})

test('one project total excludes unassigned usage', () => {
  const ledger = buildLedger({
    projects: cloneSampleProjects(),
    projectFilter: 'aoy',
    toolFilter: 'all',
    modelFilter: 'all',
    hasSample: true,
  })

  assert.equal(ledger.ledgerTitle, '工作区账本')
  assert.equal(ledger.totalLabel, '当前项目总计')
  assert.ok(ledger.totals !== null)
  assert.equal(ledger.totals.total, 310_800)
})
