import assert from 'node:assert/strict'
import test from 'node:test'
import {
  emptyTraySummary,
  nextWindowVisibility,
  readTraySummary,
  shouldAcceptTrayClick,
  trayClickGapMs,
  trayMenuLabels,
  trayScanMenu,
  traySummary,
  trayTooltip,
} from './tray-summary'

const known = (value: number) => ({ state: 'known' as const, value })

test('tray summary ranks the five projects with usage today', () => {
  const summary = traySummary({
    total: known(1_297_300_000),
    duration: known(11_700_000),
    projects: [
      { name: 'quiet', today: known(0) },
      { name: 'phoben/aoy-erp', today: known(652_000_000) },
      { name: 'missing', today: { state: 'unknown' } },
      { name: 'phoben/clue-ruoyi', today: known(657_600_000) },
      { name: 'beta', today: known(20) },
      { name: 'alpha', today: known(20) },
      { name: 'gamma', today: known(30) },
      { name: 'delta', today: known(10) },
    ],
  })
  assert.deepEqual(
    summary.projects.map((project) => project.name),
    ['phoben/clue-ruoyi', 'phoben/aoy-erp', 'gamma', 'alpha', 'beta'],
  )
  assert.equal(summary.totalTokens, 1_297_300_000)
  assert.equal(trayTooltip(summary).split('\n').length, 6)
  assert.equal(trayTooltip(summary).startsWith('今日总用量 1297.3M\nphoben/clue-ruoyi 657.6M'), true)
  assert.deepEqual(trayMenuLabels(summary), [
    '打开主窗口',
    '今日总 Tokens 消耗：1297.3M',
    '今日总耗时：3.3小时',
    '数据刷新频率',
    '退出',
  ])
})

test('tray summary keeps a known zero and an unsupported duration', () => {
  const summary = traySummary({
    total: known(0),
    duration: { state: 'unsupported' },
    projects: [],
  })
  assert.equal(formatLine(summary), '今日总用量 0')
  assert.equal(trayMenuLabels(summary)[2], '今日总耗时：不适用')
  const unknown = traySummary({
    total: { state: 'unknown' },
    duration: { state: 'unknown' },
    projects: [],
  })
  assert.equal(trayMenuLabels(unknown)[1], '今日总 Tokens 消耗：—')
  assert.equal(trayMenuLabels(unknown)[2], '今日总耗时：—')
  assert.equal(trayMenuLabels(emptyTraySummary)[0], '打开主窗口')
})

test('tray tooltip stays within the Windows hover limit', () => {
  const summary = traySummary({
    total: known(10),
    duration: known(0),
    projects: [
      { name: 'one/very-long-repository-name-that-cannot-fit-beside-four-others', today: known(50) },
      { name: 'two/another-very-long-repository-name-that-also-needs-clipping', today: known(40) },
      { name: 'three/yet-another-long-repository-name-for-the-tooltip', today: known(30) },
      { name: 'four/still-a-long-repository-name-for-the-same-tooltip', today: known(20) },
      { name: 'five/the-last-long-repository-name-in-the-tooltip', today: known(15) },
    ],
  })
  const tooltip = trayTooltip(summary)
  assert.equal(tooltip.length <= 127, true)
  assert.equal(tooltip.startsWith('今日总用量 10'), true)
  assert.equal(tooltip.includes('\n'), true)
})

test('tray click toggles once per double-click gap', () => {
  assert.equal(shouldAcceptTrayClick(0, trayClickGapMs), true)
  assert.equal(shouldAcceptTrayClick(1_000, 1_499), false)
  assert.equal(nextWindowVisibility(true, false), 'hide')
  assert.equal(nextWindowVisibility(true, true), 'show')
  assert.equal(nextWindowVisibility(false, false), 'show')
  assert.deepEqual(
    trayScanMenu.map((item) => item.mode),
    ['live', 'standard', 'delayed'],
  )
})

test('tray summary from the worker is a plain object', () => {
  const summary = readTraySummary({
    totalTokens: 12,
    durationMs: 0,
    durationState: 'known',
    projects: [{ name: 'alpha', tokens: 12 }],
  })
  assert.equal(trayMenuLabels(summary)[2], '今日总耗时：0.0小时')
  assert.throws(() => readTraySummary({ totalTokens: 1, durationMs: null, durationState: 'later', projects: [] }), /今日用量没有读出/)
})

function formatLine(summary: ReturnType<typeof traySummary>): string {
  return trayTooltip(summary)
}
