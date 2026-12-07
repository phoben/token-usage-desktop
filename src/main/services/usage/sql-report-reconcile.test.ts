import assert from 'node:assert/strict'
import test from 'node:test'
import type { ReportQuery } from '../../../shared/contracts/usage-report'
import type { ToolDescriptor } from '../ingestion/types'
import { statDay } from './aggregate'
import { claudeFinal, codexEvent } from './examples'
import { metricValue } from './metric'
import { buildUsageReport, type ReportEvent } from './report'
import { reportDaysForQuery } from './report-days'

const tools: readonly ToolDescriptor[] = [
  { toolId: 'codex', displayName: 'Codex', iconKey: 'codex', platforms: ['win32'], durationCapability: 'recorded-turn' },
  { toolId: 'claude-code', displayName: 'Claude Code', iconKey: 'claude', platforms: ['win32'], durationCapability: 'recorded-turn' },
]

const timeZone = 'Asia/Shanghai'

function event(
  base: typeof codexEvent,
  eventKey: string,
  occurredAt: string,
  projectId: string | null,
  projectName: string | null,
): ReportEvent {
  return {
    event: { ...base, eventKey, occurredAt },
    projectId,
    projectName,
    directory: projectId === null ? { directoryKey: 'dir-u', label: 'D:/sample/unassigned' } : { directoryKey: 'dir-a', label: 'D:/sample/aoy' },
  }
}

test('scoped day selection matches full buildUsageReport on synthetic samples', () => {
  const source: ReportEvent[] = [
    event(codexEvent, 'attr-1', '2026-12-03T08:00:00.000Z', 'aoy', '奥芸'),
    event(claudeFinal, 'unassigned-1', '2026-12-03T09:00:00.000Z', null, null),
    event(codexEvent, 'history-1', '2026-11-20T08:00:00.000Z', 'aoy', '奥芸'),
  ]
  const query: ReportQuery = {
    projectId: null,
    groupId: null,
    toolId: null,
    model: null,
    startDay: '2026-12-03',
    endDay: '2026-12-03',
    today: '2026-12-03',
    timeZone,
  }
  const days = new Set(reportDaysForQuery(query))
  const scoped = source.filter((item) => days.has(statDay(item.event.occurredAt, timeZone)))
  const full = buildUsageReport(source, query, tools, { includeSessions: true })
  const narrow = buildUsageReport(scoped, query, tools, { includeSessions: true })
  assert.equal(metricValue(full.totals.total), metricValue(narrow.totals.total))
  assert.equal(full.unassignedEventCount, narrow.unassignedEventCount)
  assert.equal(full.projectsInScope.length, narrow.projectsInScope.length)
  assert.equal(scoped.length, 3)
})