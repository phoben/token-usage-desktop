import type {
  ReportModelNode,
  ReportProjectNode,
  ReportProjectReference,
  ReportQuery,
  ReportToolNode,
  ReportToolOption,
  ReportUsage,
  UnassignedItem,
  UsageReport,
} from '../../../shared/contracts/usage-report'
import type { ToolDescriptor } from '../ingestion/types'
import type { BookedUsage } from './account'
import { aggregate, statDay } from './aggregate'
import { eventIdentity, type StoredEvent } from './event'

export type ReportEvent = {
  readonly event: StoredEvent
  readonly projectId: string | null
  readonly projectName: string | null
  readonly directories?: readonly { readonly directoryKey: string; readonly label: string }[]
}

const dayPattern = /^\d{4}-\d{2}-\d{2}$/

export function buildUsageReport(
  events: readonly ReportEvent[],
  query: ReportQuery,
  tools: readonly ToolDescriptor[],
): UsageReport {
  assertReportQuery(query)
  const pageEvents = select(events, query, { project: true, tool: true, model: true })
  const attributed = pageEvents.filter((item) => item.projectId !== null)
  const unassignedEvents = select(events, query, { project: false, tool: true, model: true }).filter(
    (item) => item.projectId === null,
  )
  const optionEvents = select(events, query, { project: true, tool: false, model: false })
  const modelEvents = select(events, query, { project: true, tool: true, model: false })
  const todayEvents = events.filter((item) => dayOf(item, query.timeZone) === query.today)

  return {
    projectsInScope: projectNodes(attributed, tools, query.timeZone),
    unassigned: unassignedEvents.map((item) => unassignedItem(item, tools)).sort(byId),
    totals: toUsage(aggregate(pageEvents.map((item) => item.event), openAggregate(query.timeZone))),
    unassignedUsage: toUsage(aggregate(unassignedEvents.map((item) => item.event), openAggregate(query.timeZone))),
    unassignedEventCount: unassignedEvents.length,
    tools: toolOptions(optionEvents, tools),
    models: modelOptions(modelEvents),
    projectReferences: projectReferences(events, todayEvents, query.timeZone),
    allToday: toUsage(aggregate(todayEvents.map((item) => item.event), openAggregate(query.timeZone))).total,
    timeZone: query.timeZone,
  }
}

function assertReportQuery(query: ReportQuery): void {
  statDay('2020-01-01T00:00:00.000Z', query.timeZone)
  for (const day of [query.startDay, query.endDay, query.today]) {
    if (!dayPattern.test(day)) {
      throw new Error('统计日期无效')
    }
  }
  if (query.startDay > query.endDay) {
    throw new Error('统计日期范围无效')
  }
  assertOptionalId(query.projectId, '项目')
  assertOptionalId(query.toolId, '工具')
  assertOptionalId(query.model, '模型')
}

function assertOptionalId(value: string | null, label: string): void {
  if (value !== null && value.length === 0) {
    throw new Error(`${label}无效`)
  }
}

function select(
  events: readonly ReportEvent[],
  query: ReportQuery,
  filters: { readonly project: boolean; readonly tool: boolean; readonly model: boolean },
): ReportEvent[] {
  return events.filter((item) => {
    const day = dayOf(item, query.timeZone)
    if (day < query.startDay || day > query.endDay) {
      return false
    }
    if (filters.project && query.projectId !== null && item.projectId !== query.projectId) {
      return false
    }
    if (filters.tool && query.toolId !== null && item.event.toolId !== query.toolId) {
      return false
    }
    if (filters.model && query.model !== null && item.event.model !== query.model) {
      return false
    }
    return true
  })
}

function projectNodes(events: readonly ReportEvent[], tools: readonly ToolDescriptor[], timeZone: string): ReportProjectNode[] {
  const projects = new Map<string, ReportEvent[]>()
  for (const item of events) {
    if (item.projectId === null) {
      continue
    }
    const group = projects.get(item.projectId) ?? []
    group.push(item)
    projects.set(item.projectId, group)
  }
  return [...projects.entries()]
    .map(([projectId, group]) => {
      const named = group.find((item) => item.projectName !== null && item.projectName.length > 0)
      return {
        projectId,
        projectName: named?.projectName ?? projectId,
        usage: toUsage(aggregate(group.map((item) => item.event), openAggregate(timeZone))),
        tools: toolNodes(group, tools, timeZone),
        directories: directoriesOf(group),
      }
    })
    .sort((left, right) => left.projectName.localeCompare(right.projectName, 'zh-CN'))
}

function directoriesOf(events: readonly ReportEvent[]): { directoryKey: string; label: string }[] {
  const seen = new Set<string>()
  const directories: { directoryKey: string; label: string }[] = []
  for (const item of events) {
    for (const directory of item.directories ?? []) {
      if (seen.has(directory.directoryKey)) {
        continue
      }
      seen.add(directory.directoryKey)
      directories.push({ directoryKey: directory.directoryKey, label: directory.label })
    }
  }
  return directories
}

function toolNodes(events: readonly ReportEvent[], tools: readonly ToolDescriptor[], timeZone: string): ReportToolNode[] {
  const grouped = new Map<string, ReportEvent[]>()
  for (const item of events) {
    const group = grouped.get(item.event.toolId) ?? []
    group.push(item)
    grouped.set(item.event.toolId, group)
  }
  return [...grouped.entries()]
    .map(([toolId, group]) => {
      const info = describeTool(tools, toolId)
      return {
        toolId,
        toolName: info.name,
        iconKey: info.iconKey,
        usage: toUsage(aggregate(group.map((item) => item.event), openAggregate(timeZone))),
        models: modelNodes(group, timeZone),
      }
    })
    .sort((left, right) => left.toolName.localeCompare(right.toolName, 'zh-CN'))
}

function modelNodes(events: readonly ReportEvent[], timeZone: string): ReportModelNode[] {
  const grouped = new Map<string, ReportEvent[]>()
  for (const item of events) {
    const key = item.event.model ?? ''
    const group = grouped.get(key) ?? []
    group.push(item)
    grouped.set(key, group)
  }
  return [...grouped.entries()]
    .map(([key, group]) => ({
      model: key.length === 0 ? null : key,
      usage: toUsage(aggregate(group.map((item) => item.event), openAggregate(timeZone))),
    }))
    .sort((left, right) => (left.model ?? '').localeCompare(right.model ?? '', 'zh-CN'))
}

function unassignedItem(item: ReportEvent, tools: readonly ToolDescriptor[]): UnassignedItem {
  const info = describeTool(tools, item.event.toolId)
  return {
    id: eventIdentity(item.event),
    toolId: item.event.toolId,
    toolName: info.name,
    model: item.event.model,
    usage: toUsage(aggregate([item.event], openAggregate('Asia/Shanghai'))),
  }
}

function toolOptions(events: readonly ReportEvent[], tools: readonly ToolDescriptor[]): ReportToolOption[] {
  const options = new Map<string, ReportToolOption>()
  for (const tool of tools) {
    options.set(tool.toolId, { toolId: tool.toolId, displayName: tool.displayName, iconKey: tool.iconKey })
  }
  for (const item of events) {
    if (options.has(item.event.toolId)) {
      continue
    }
    options.set(item.event.toolId, {
      toolId: item.event.toolId,
      displayName: item.event.toolId,
      iconKey: item.event.toolId,
    })
  }
  return [...options.values()].sort((left, right) => left.displayName.localeCompare(right.displayName, 'zh-CN'))
}

function modelOptions(events: readonly ReportEvent[]): string[] {
  const models = new Set<string>()
  for (const item of events) {
    if (item.event.model !== null && item.event.model.length > 0) {
      models.add(item.event.model)
    }
  }
  return [...models].sort((left, right) => left.localeCompare(right, 'zh-CN'))
}

function projectReferences(
  events: readonly ReportEvent[],
  todayEvents: readonly ReportEvent[],
  timeZone: string,
): ReportProjectReference[] {
  const names = new Map<string, string>()
  for (const item of events) {
    if (item.projectId === null) {
      continue
    }
    const named = item.projectName !== null && item.projectName.length > 0 ? item.projectName : item.projectId
    const current = names.get(item.projectId)
    if (current === undefined || (current === item.projectId && named !== item.projectId)) {
      names.set(item.projectId, named)
    }
  }
  return [...names.entries()]
    .map(([projectId, name]) => {
      const todays = todayEvents.filter((item) => item.projectId === projectId)
      return {
        projectId,
        name,
        today: toUsage(aggregate(todays.map((item) => item.event), openAggregate(timeZone))).total,
      }
    })
    .sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'))
}

function describeTool(tools: readonly ToolDescriptor[], toolId: string): { name: string; iconKey: string | null } {
  const found = tools.find((tool) => tool.toolId === toolId)
  if (found === undefined) {
    return { name: toolId, iconKey: null }
  }
  return { name: found.displayName, iconKey: found.iconKey }
}

function dayOf(item: ReportEvent, timeZone: string): string {
  return statDay(item.event.occurredAt, timeZone)
}

function openAggregate(timeZone: string): { toolId: null; day: null; timeZone: string } {
  return { toolId: null, day: null, timeZone }
}

function toUsage(booked: BookedUsage): ReportUsage {
  return {
    input: booked.input,
    output: booked.output,
    cache: booked.cache,
    total: booked.total,
  }
}

function byId(left: UnassignedItem, right: UnassignedItem): number {
  return left.id.localeCompare(right.id, 'zh-CN')
}
