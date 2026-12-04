import type {
  ReportModelNode,
  ReportProjectNode,
  ReportSessionNode,
  OmittedWorkspace,
  ReportProjectReference,
  ReportQuery,
  ReportToolNode,
  ReportToolOption,
  ReportUsage,
  ReportWorkspaceNode,
  UnassignedItem,
  UsageReport,
} from '../../../shared/contracts/usage-report'
import type { ToolDescriptor } from '../ingestion/types'
import type { ProjectCatalogEntry } from './assignment-store'
import type { BookedUsage } from './account'
import { aggregate, statDay } from './aggregate'
import { isInsideDirectory } from '../../directory-exclusion'
import { eventIdentity, type StoredEvent } from './event'

export type ReportEvent = {
  readonly event: StoredEvent
  readonly projectId: string | null
  readonly projectName: string | null
  readonly directory?: { readonly directoryKey: string; readonly label: string } | null
  readonly directories?: readonly { readonly directoryKey: string; readonly label: string }[]
  readonly session?: { readonly sessionKey: string; readonly startedAt: string; readonly title: string } | null
}

const dayPattern = /^\d{4}-\d{2}-\d{2}$/

export function buildUsageReport(
  sourceEvents: readonly ReportEvent[],
  query: ReportQuery,
  tools: readonly ToolDescriptor[],
  options?: {
    readonly includeUnassignedItems?: boolean
    readonly suppressedUnassignedIds?: ReadonlySet<string>
    readonly includeHiddenUnassigned?: boolean
    readonly excludedDirectories?: readonly string[]
    readonly projectCatalog?: ReadonlyMap<string, ProjectCatalogEntry>
  },
): UsageReport {
  assertReportQuery(query)
  const scoped = select(sourceEvents, query, { project: true, tool: true, model: true })
  const omitted = omittedWorkspaces(scoped, options?.excludedDirectories)
  const events = sourceEvents.filter((item) => !isExcludedWorkspace(item.directory?.label ?? null, options?.excludedDirectories))
  const pageEvents = select(events, query, { project: true, tool: true, model: true })
  const attributed = pageEvents.filter((item) => item.projectId !== null)
  const unassignedCandidates = select(events, query, { project: false, tool: true, model: true }).filter(
    (item) => item.projectId === null,
  )
  const suppressed = options?.suppressedUnassignedIds
  const unassignedEvents = unassignedCandidates.filter((item) => !isSuppressedUnassigned(item, suppressed))
  const unassignedListSource =
    options?.includeHiddenUnassigned === true ? unassignedCandidates : unassignedEvents
  const optionEvents = select(events, query, { project: true, tool: false, model: false })
  const modelEvents = select(events, query, { project: true, tool: true, model: false })
  const todayEvents = events.filter((item) => dayOf(item, query.timeZone) === query.today)

  return {
    projectsInScope: projectNodes(attributed, tools, query.timeZone),
    unassigned:
      options?.includeUnassignedItems === false
        ? []
        : unassignedListSource
            .map((item) => unassignedItem(item, tools, query.timeZone, isSuppressedUnassigned(item, suppressed)))
            .sort(byOccurredAtDesc),
    totals: toUsage(aggregate(pageEvents.map((item) => item.event), openAggregate(query.timeZone))),
    unassignedUsage: toUsage(aggregate(unassignedEvents.map((item) => item.event), openAggregate(query.timeZone))),
    unassignedEventCount: unassignedEvents.length,
    tools: toolOptions(optionEvents, tools),
    models: modelOptions(modelEvents),
    projectReferences: projectReferences(events, todayEvents, query.timeZone, options?.projectCatalog, options?.excludedDirectories),
    omittedWorkspaces: omitted,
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
        workspaces: workspaceNodes(group, tools, timeZone),
        directories: directoriesOf(group),
      }
    })
    .sort((left, right) => left.projectName.localeCompare(right.projectName, 'zh-CN'))
}

function workspaceNodes(events: readonly ReportEvent[], tools: readonly ToolDescriptor[], timeZone: string): ReportWorkspaceNode[] {
  const groups = new Map<string, ReportEvent[]>()
  for (const item of events) {
    const key = item.directory?.directoryKey ?? ''
    const group = groups.get(key) ?? []
    group.push(item)
    groups.set(key, group)
  }
  return [...groups.entries()]
    .map(([directoryKey, group]) => {
      const label = group.find((item) => item.directory !== null && item.directory !== undefined)?.directory?.label ?? ''
      return {
        directoryKey: directoryKey.length === 0 ? 'unknown' : directoryKey,
        name: directoryKey.length === 0 ? '未标明工作区' : workspaceDisplayName(label),
        usage: toUsage(aggregate(group.map((item) => item.event), openAggregate(timeZone))),
        tools: toolNodes(group, tools, timeZone),
      }
    })
    .sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'))
}

export function workspaceDisplayName(label: string): string {
  const parts = directoryParts(label)
  return parts[parts.length - 1] ?? (label.length > 0 ? label : '未标明工作区')
}

function absoluteDirectoryPath(label: string | null): string | null {
  if (label === null) {
    return null
  }
  if (label.includes('/') || label.includes('\\') || /^[A-Za-z]:/.test(label)) {
    return label
  }
  return null
}

function directoryParts(label: string): string[] {
  return label.split(/[/\\]/).filter((part) => part.length > 0 && !/^[A-Za-z]:$/.test(part))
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
        sessions: sessionNodes(group, timeZone),
      }
    })
    .sort((left, right) => left.toolName.localeCompare(right.toolName, 'zh-CN'))
}

function sessionNodes(events: readonly ReportEvent[], timeZone: string): ReportSessionNode[] {
  const grouped = new Map<string, ReportEvent[]>()
  for (const item of events) {
    const key = item.session?.sessionKey ?? ''
    const group = grouped.get(key) ?? []
    group.push(item)
    grouped.set(key, group)
  }
  return [...grouped.entries()]
    .map(([sessionKey, group]) => {
      const startedAt = group.find((item) => (item.session?.startedAt.length ?? 0) > 0)?.session?.startedAt ?? null
      const title = group.map((item) => item.session?.title ?? '').find((item) => item.length > 0) ?? ''
      const timeLabel = formatSessionLabel(startedAt, timeZone)
      return {
        sessionKey: sessionKey.length === 0 ? 'unknown' : sessionKey,
        startedAt,
        timeLabel,
        label: title.length > 0 ? title : timeLabel,
        usage: toUsage(aggregate(group.map((item) => item.event), openAggregate(timeZone))),
        models: modelNodes(group, timeZone),
      }
    })
    .sort((left, right) => compareSessions(left, right))
}

function compareSessions(left: ReportSessionNode, right: ReportSessionNode): number {
  if (left.startedAt === null && right.startedAt === null) {
    return left.label.localeCompare(right.label, 'zh-CN')
  }
  if (left.startedAt === null) {
    return 1
  }
  if (right.startedAt === null) {
    return -1
  }
  return right.startedAt.localeCompare(left.startedAt)
}

function formatSessionLabel(startedAt: string | null, timeZone: string): string {
  if (startedAt === null) {
    return '未标明会话'
  }
  const date = new Date(startedAt)
  if (Number.isNaN(date.getTime())) {
    return '未标明会话'
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const pick = (type: Intl.DateTimeFormatPartTypes): string => parts.find((part) => part.type === type)?.value ?? ''
  return `${pick('year')}-${pick('month')}-${pick('day')} ${pick('hour')}:${pick('minute')}:${pick('second')}`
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

function unassignedItem(item: ReportEvent, tools: readonly ToolDescriptor[], timeZone: string, hidden: boolean): UnassignedItem {
  const info = describeTool(tools, item.event.toolId)
  const directoryLabel = item.directory?.label ?? null
  return {
    id: eventIdentity(item.event),
    toolId: item.event.toolId,
    toolName: info.name,
    model: item.event.model,
    workspaceName: directoryLabel === null ? null : workspaceDisplayName(directoryLabel),
    workspacePath: absoluteDirectoryPath(directoryLabel),
    sessionLabel:
      item.session === null || item.session === undefined
        ? null
        : item.session.title.length > 0
          ? item.session.title
          : formatSessionLabel(item.session.startedAt, timeZone),
    occurredAt: item.event.occurredAt,
    statDay: statDay(item.event.occurredAt, timeZone),
    hidden,
    usage: toUsage(aggregate([item.event], openAggregate(timeZone))),
  }
}

function isExcludedWorkspace(label: string | null, directories: readonly string[] | undefined): boolean {
  return matchingExcludedRoot(label, directories) !== null
}

function matchingExcludedRoot(label: string | null, directories: readonly string[] | undefined): string | null {
  if (label === null || directories === undefined || directories.length === 0) {
    return null
  }
  const matches = directories.filter((directory) => isInsideDirectory(directory, label))
  return matches.sort((left, right) => right.length - left.length)[0] ?? null
}

function omittedWorkspaces(events: readonly ReportEvent[], directories: readonly string[] | undefined): OmittedWorkspace[] {
  const byLabel = new Map<string, string>()
  for (const item of events) {
    const label = item.directory?.label ?? null
    const root = matchingExcludedRoot(label, directories)
    if (label === null || root === null || byLabel.has(label)) {
      continue
    }
    byLabel.set(label, root)
  }
  return [...byLabel.entries()]
    .map(([label, excludedBy]) => ({ label, excludedBy }))
    .sort((left, right) => left.label.localeCompare(right.label, 'zh-CN'))
}

function isSuppressedUnassigned(item: ReportEvent, suppressed: ReadonlySet<string> | undefined): boolean {
  if (suppressed === undefined || suppressed.size === 0) {
    return false
  }
  return suppressed.has(eventIdentity(item.event))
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
  catalog?: ReadonlyMap<string, ProjectCatalogEntry>,
  directories?: readonly string[],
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
      const meta = catalog?.get(projectId)
      return {
        projectId,
        name,
        today: toUsage(aggregate(todays.map((item) => item.event), openAggregate(timeZone))).total,
        remoteUrl: meta?.remoteUrl ?? null,
        ownerName: meta?.ownerName ?? null,
        authorName: meta?.authorName ?? null,
        authorEmail: meta?.authorEmail ?? null,
        branchName: meta?.branchName ?? null,
        workspaceLabels: meta?.workspaceLabels ?? [],
        excludedWorkspaceLabels: (meta?.workspaceLabels ?? []).filter(
          (label) => matchingExcludedRoot(label, directories) !== null,
        ),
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

function byOccurredAtDesc(left: UnassignedItem, right: UnassignedItem): number {
  const compared = right.occurredAt.localeCompare(left.occurredAt)
  return compared === 0 ? left.id.localeCompare(right.id, 'zh-CN') : compared
}
