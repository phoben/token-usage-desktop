import { calendarDaySpan, enumerateCalendarDays, shiftCalendarDay } from '../../../shared/calendar-day'
import { countUnassignedWorkspaces } from '../../../shared/unassigned-workspace'
import type {
  ReportDailyLedgerEntry,
  ReportDailyTrend,
  ReportDailyTrendSlice,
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
import { attachDuration, durationMetricForTools, placeTurnDurations, selectPlacedTurns, type PlacedTurnDuration } from './duration-report'
import { isInsideDirectory } from '../../directory-exclusion'
import { eventIdentity, type StoredEvent } from './event'
import { unsupportedMetric } from './metric'
import type { StoredTurnDuration } from './turn-duration'

export type ReportEvent = {
  readonly event: StoredEvent
  readonly projectId: string | null
  readonly projectName: string | null
  readonly directory?: { readonly directoryKey: string; readonly label: string } | null
  readonly directories?: readonly { readonly directoryKey: string; readonly label: string }[]
  readonly session?: { readonly sessionKey: string; readonly startedAt: string; readonly title: string } | null
}

const dayPattern = /^\d{4}-\d{2}-\d{2}$/
const minTrendDays = 14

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
    readonly turnDurations?: readonly StoredTurnDuration[]
    readonly groupMemberIds?: ReadonlySet<string>
    readonly includeSessions?: boolean
  },
): UsageReport {
  assertReportQuery(query)
  const placedTurns = placeTurnDurations(
    sourceEvents.filter((item) => !isExcludedWorkspace(item.directory?.label ?? null, options?.excludedDirectories)),
    options?.turnDurations ?? [],
  )
  const durationContext: DurationContext = {
    turns: placedTurns,
    tools,
    query,
    ...(options?.excludedDirectories === undefined ? {} : { excludedDirectories: options.excludedDirectories }),
  }
  const groupMemberIds = options?.groupMemberIds
  const scoped = select(sourceEvents, query, { project: true, tool: true, model: true }, groupMemberIds)
  const omitted = omittedWorkspaces(scoped, options?.excludedDirectories)
  const events = sourceEvents.filter((item) => !isExcludedWorkspace(item.directory?.label ?? null, options?.excludedDirectories))
  const pageFilters = { project: true, tool: true, model: true } as const
  const pageEvents = select(events, query, pageFilters, groupMemberIds)
  const distributionEvents = select(events, { ...query, toolId: null }, pageFilters, groupMemberIds)
  const attributed = pageEvents.filter((item) => item.projectId !== null)
  const unassignedCandidates = select(events, query, { project: false, tool: true, model: true }, groupMemberIds).filter(
    (item) => item.projectId === null,
  )
  const suppressed = options?.suppressedUnassignedIds
  const unassignedEvents = unassignedCandidates.filter((item) => !isSuppressedUnassigned(item, suppressed))
  const unassignedListSource =
    options?.includeHiddenUnassigned === true ? unassignedCandidates : unassignedEvents
  const optionEvents = select(events, query, { project: true, tool: false, model: false }, groupMemberIds)
  const modelEvents = select(events, query, { project: true, tool: true, model: false }, groupMemberIds)
  const todayEvents = events.filter((item) => dayOf(item, query.timeZone) === query.today)
  return {
    projectsInScope: projectNodes(attributed, tools, query.timeZone, durationContext, options?.includeSessions !== false),
    unassigned:
      options?.includeUnassignedItems === false
        ? []
        : unassignedListSource
            .map((item) => unassignedItem(item, tools, query.timeZone, isSuppressedUnassigned(item, suppressed)))
            .sort(byOccurredAtDesc),
    totals: usageFrom(
      pageEvents.map((item) => item.event),
      query.timeZone,
      durationContext,
      pageFilters,
      () => true,
    ),
    unassignedUsage: usageFrom(
      unassignedEvents.map((item) => item.event),
      query.timeZone,
      durationContext,
      { project: false, tool: true, model: true },
      (turn) => turn.projectId === null,
    ),
    unassignedEventCount: unassignedEvents.length,
    unassignedWorkspaceCount: countUnassignedWorkspaces(unassignedEvents.map(workspaceCountParts)),
    toolDistribution: toolNodes(distributionEvents, tools, query.timeZone, durationContext, options?.includeSessions !== false),
    tools: toolOptions(optionEvents, tools),
    models: modelOptions(modelEvents),
    projectReferences: projectReferences(
      events,
      todayEvents,
      query.timeZone,
      durationContext,
      options?.projectCatalog,
      options?.excludedDirectories,
    ),
    groupReferences: [],
    sidebarLayout: [],
    omittedWorkspaces: omitted,
    allToday: toTokenUsage(aggregate(todayEvents.map((item) => item.event), openAggregate(query.timeZone))).total,
    dailyTrend: dailyTrend(events, query, durationContext, tools, groupMemberIds),
    dailyLedger: dailyLedger(events, unassignedEvents, query, durationContext, tools, groupMemberIds),
    timeZone: query.timeZone,
  }
}

function dailyLedger(
  events: readonly ReportEvent[],
  unassignedEvents: readonly ReportEvent[],
  query: ReportQuery,
  duration: DurationContext,
  tools: readonly ToolDescriptor[],
  groupMemberIds?: ReadonlySet<string>,
): readonly ReportDailyLedgerEntry[] {
  if (calendarDaySpan(query.startDay, query.endDay) < 2) {
    return []
  }
  const filters = { project: true, tool: true, model: true } as const
  const pageEvents = select(events, query, filters, groupMemberIds)
  const includeUnassigned = query.projectId === null
  const source = includeUnassigned
    ? [...pageEvents.filter((item) => item.projectId !== null), ...unassignedEvents]
    : pageEvents.filter((item) => item.projectId !== null)
  const buckets = new Map<string, ReportEvent[]>()
  for (const item of source) {
    const day = dayOf(item, query.timeZone)
    if (day < query.startDay || day > query.endDay) {
      continue
    }
    const projectKey = item.projectId ?? '__unassigned__'
    const modelKey = modelTrendKey(item.event.model)
    const key = `${day}\0${projectKey}\0${item.event.toolId}\0${modelKey}`
    const bucket = buckets.get(key)
    if (bucket === undefined) {
      buckets.set(key, [item])
    } else {
      bucket.push(item)
    }
  }
  const entries: ReportDailyLedgerEntry[] = []
  for (const [key, group] of buckets) {
    const parts = key.split('\0')
    const day = parts[0]
    const projectKey = parts[1]
    const toolId = parts[2]
    const modelKey = parts[3]
    if (day === undefined || projectKey === undefined || toolId === undefined || modelKey === undefined) {
      continue
    }
    const projectId = projectKey === '__unassigned__' ? null : projectKey
    const first = group[0]
    const projectName = projectId === null ? '待归属' : (first?.projectName ?? projectId)
    const tool = describeTool(tools, toolId)
    const usage = usageFrom(
      group.map((entry) => entry.event),
      query.timeZone,
      duration,
      filters,
      (turn) => {
        if (statDay(turn.endedAt, query.timeZone) !== day) {
          return false
        }
        if (projectId === null) {
          if (turn.projectId !== null) {
            return false
          }
        } else if (turn.projectId !== projectId) {
          return false
        }
        if (turn.toolId !== toolId) {
          return false
        }
        return modelTrendKey(turn.model) === modelKey
      },
    )
    entries.push({
      day,
      projectId,
      projectName,
      toolId,
      toolName: tool.name,
      iconKey: tool.iconKey,
      model: modelKey === '__unknown__' ? null : modelKey,
      usage,
    })
  }
  return entries.sort(compareDailyLedgerEntry)
}

function compareDailyLedgerEntry(left: ReportDailyLedgerEntry, right: ReportDailyLedgerEntry): number {
  const byDay = right.day.localeCompare(left.day)
  if (byDay !== 0) {
    return byDay
  }
  if (left.projectId === null && right.projectId !== null) {
    return 1
  }
  if (left.projectId !== null && right.projectId === null) {
    return -1
  }
  const byProject = left.projectName.localeCompare(right.projectName, 'zh-CN')
  if (byProject !== 0) {
    return byProject
  }
  const byTool = left.toolName.localeCompare(right.toolName, 'zh-CN')
  if (byTool !== 0) {
    return byTool
  }
  const leftModel = left.model ?? ''
  const rightModel = right.model ?? ''
  return leftModel.localeCompare(rightModel, 'zh-CN')
}

function dailyTrend(
  events: readonly ReportEvent[],
  query: ReportQuery,
  duration: DurationContext,
  tools: readonly ToolDescriptor[],
  groupMemberIds?: ReadonlySet<string>,
): ReportDailyTrend {
  const filters = { project: true, tool: true, model: true } as const
  const window = trendWindow(query)
  const trendEvents = select(events, { ...query, startDay: window.startDay, endDay: window.endDay }, filters, groupMemberIds)
  const eventsByDay = bucketEventsByDay(trendEvents, query.timeZone)
  const points = enumerateCalendarDays(window.startDay, window.endDay).map((day) => {
    const dayEvents = eventsByDay.get(day) ?? []
    const usage = usageFrom(
      dayEvents.map((item) => item.event),
      query.timeZone,
      duration,
      filters,
      (turn) => statDay(turn.endedAt, query.timeZone) === day,
    )
    return {
      day,
      total: usage.total,
      duration: usage.duration,
      tools: trendBreakdownSlices(dayEvents, day, 'tool', tools, query, duration),
      models: trendBreakdownSlices(dayEvents, day, 'model', tools, query, duration),
    }
  })
  return {
    startDay: window.startDay,
    endDay: window.endDay,
    rangeStartDay: query.startDay,
    rangeEndDay: query.endDay,
    points,
  }
}

function trendBreakdownSlices(
  dayEvents: readonly ReportEvent[],
  day: string,
  dimension: 'tool' | 'model',
  tools: readonly ToolDescriptor[],
  query: ReportQuery,
  duration: DurationContext,
): ReportDailyTrendSlice[] {
  if (dayEvents.length === 0) {
    return []
  }
  const filters = { project: true, tool: true, model: true } as const
  const grouped = new Map<string, ReportEvent[]>()
  for (const item of dayEvents) {
    const key = dimension === 'tool' ? item.event.toolId : modelTrendKey(item.event.model)
    const bucket = grouped.get(key) ?? []
    bucket.push(item)
    grouped.set(key, bucket)
  }
  return [...grouped.entries()]
    .map(([key, group]) => {
      const usage = usageFrom(
        group.map((entry) => entry.event),
        query.timeZone,
        duration,
        filters,
        (turn) => {
          if (statDay(turn.endedAt, query.timeZone) !== day) {
            return false
          }
          if (dimension === 'tool') {
            return turn.toolId === key
          }
          return modelTrendKey(turn.model) === key
        },
      )
      return {
        key,
        label: dimension === 'tool' ? describeTool(tools, key).name : modelTrendLabel(key),
        iconKey: dimension === 'tool' ? describeTool(tools, key).iconKey : null,
        total: usage.total,
        duration: usage.duration,
      }
    })
    .sort((left, right) => compareMetricDesc(left.total, right.total))
}

function modelTrendKey(model: string | null): string {
  if (model === null || model.length === 0) {
    return '__unknown__'
  }
  return model
}

function modelTrendLabel(key: string): string {
  return key === '__unknown__' ? '未标明模型' : key
}

function compareMetricDesc(left: ReportUsage['total'], right: ReportUsage['total']): number {
  const leftValue = left.state === 'known' ? left.value : null
  const rightValue = right.state === 'known' ? right.value : null
  if (leftValue === null && rightValue === null) {
    return 0
  }
  if (leftValue === null) {
    return 1
  }
  if (rightValue === null) {
    return -1
  }
  return rightValue - leftValue
}

function trendWindow(query: ReportQuery): { readonly startDay: string; readonly endDay: string } {
  if (calendarDaySpan(query.startDay, query.endDay) >= 2) {
    return { startDay: query.startDay, endDay: query.endDay }
  }
  return {
    startDay: shiftCalendarDay(query.endDay, -(minTrendDays - 1)),
    endDay: query.endDay,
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
  if (query.groupId !== null && query.projectId !== null) {
    throw new Error('项目与分组不可同时筛选')
  }
  assertOptionalId(query.projectId, '项目')
  assertOptionalId(query.groupId, '分组')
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
  groupMemberIds?: ReadonlySet<string>,
): ReportEvent[] {
  return events.filter((item) => {
    const day = dayOf(item, query.timeZone)
    if (day < query.startDay || day > query.endDay) {
      return false
    }
    if (filters.project && query.groupId !== null) {
      if (item.projectId === null || groupMemberIds === undefined || !groupMemberIds.has(item.projectId)) {
        return false
      }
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

type DurationContext = {
  readonly turns: readonly PlacedTurnDuration[]
  readonly tools: readonly ToolDescriptor[]
  readonly query: ReportQuery
  readonly excludedDirectories?: readonly string[]
}

function projectNodes(
  events: readonly ReportEvent[],
  tools: readonly ToolDescriptor[],
  timeZone: string,
  duration: DurationContext,
  includeSessions: boolean,
): ReportProjectNode[] {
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
        usage: usageFrom(
          group.map((item) => item.event),
          timeZone,
          duration,
          { project: true, tool: true, model: true },
          (turn) => turn.projectId === projectId,
        ),
        tools: toolNodes(group, tools, timeZone, duration, includeSessions),
        workspaces: workspaceNodes(group, tools, timeZone, duration, includeSessions),
        directories: directoriesOf(group),
      }
    })
    .sort((left, right) => left.projectName.localeCompare(right.projectName, 'zh-CN'))
}

function workspaceNodes(
  events: readonly ReportEvent[],
  tools: readonly ToolDescriptor[],
  timeZone: string,
  duration: DurationContext,
  includeSessions: boolean,
): ReportWorkspaceNode[] {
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
      const resolvedKey = directoryKey.length === 0 ? 'unknown' : directoryKey
      return {
        directoryKey: resolvedKey,
        name: directoryKey.length === 0 ? '未标明工作区' : workspaceDisplayName(label),
        usage: usageFrom(
          group.map((item) => item.event),
          timeZone,
          duration,
          { project: true, tool: true, model: true },
          (turn) => (turn.directoryKey ?? 'unknown') === resolvedKey,
        ),
        tools: toolNodes(group, tools, timeZone, duration, includeSessions),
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

function toolNodes(
  events: readonly ReportEvent[],
  tools: readonly ToolDescriptor[],
  timeZone: string,
  duration: DurationContext,
  includeSessions: boolean,
): ReportToolNode[] {
  const grouped = new Map<string, ReportEvent[]>()
  for (const item of events) {
    const group = grouped.get(item.event.toolId) ?? []
    group.push(item)
    grouped.set(item.event.toolId, group)
  }
  return [...grouped.entries()]
    .map(([toolId, group]) => {
      const info = describeTool(tools, toolId)
      const sessions = includeSessions ? buildSessionNodes(group, timeZone, duration, toolId) : []
      return {
        toolId,
        toolName: info.name,
        iconKey: info.iconKey,
        usage: usageFrom(
          group.map((item) => item.event),
          timeZone,
          duration,
          { project: true, tool: true, model: true },
          (turn) => turn.toolId === toolId,
        ),
        sessionCount: countSessionKeys(group),
        sessions,
      }
    })
    .sort((left, right) => left.toolName.localeCompare(right.toolName, 'zh-CN'))
}

export function buildSessionNodes(
  events: readonly ReportEvent[],
  timeZone: string,
  duration: DurationContext,
  toolId: string,
): ReportSessionNode[] {
  return sessionNodes(events, timeZone, duration, toolId)
}

export function buildToolSessionContext(
  sourceEvents: readonly ReportEvent[],
  query: ReportQuery,
  tools: readonly ToolDescriptor[],
  options?: {
    readonly excludedDirectories?: readonly string[]
    readonly turnDurations?: readonly StoredTurnDuration[]
    readonly groupMemberIds?: ReadonlySet<string>
  },
): DurationContext {
  const placedTurns = placeTurnDurations(
    sourceEvents.filter((item) => !isExcludedWorkspace(item.directory?.label ?? null, options?.excludedDirectories)),
    options?.turnDurations ?? [],
  )
  return {
    turns: placedTurns,
    tools,
    query,
    ...(options?.excludedDirectories === undefined ? {} : { excludedDirectories: options.excludedDirectories }),
  }
}

function countSessionKeys(events: readonly ReportEvent[]): number {
  const keys = new Set<string>()
  for (const item of events) {
    keys.add(item.session?.sessionKey ?? '')
  }
  return keys.size
}

function sessionNodes(
  events: readonly ReportEvent[],
  timeZone: string,
  duration: DurationContext,
  toolId: string,
): ReportSessionNode[] {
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
      const resolvedKey = sessionKey.length === 0 ? 'unknown' : sessionKey
      return {
        sessionKey: resolvedKey,
        startedAt,
        timeLabel,
        label: title.length > 0 ? title : timeLabel,
        usage: usageFrom(
          group.map((item) => item.event),
          timeZone,
          duration,
          { project: true, tool: true, model: true },
          (turn) => turn.toolId === toolId && turn.sessionKey === resolvedKey,
        ),
        models: modelNodes(group, timeZone, duration, toolId, resolvedKey),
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

function modelNodes(
  events: readonly ReportEvent[],
  timeZone: string,
  duration: DurationContext,
  toolId: string,
  sessionKey: string,
): ReportModelNode[] {
  const grouped = new Map<string, ReportEvent[]>()
  for (const item of events) {
    const key = item.event.model ?? ''
    const group = grouped.get(key) ?? []
    group.push(item)
    grouped.set(key, group)
  }
  return [...grouped.entries()]
    .map(([key, group]) => {
      const model = key.length === 0 ? null : key
      return {
        model,
        usage: usageFrom(
          group.map((item) => item.event),
          timeZone,
          duration,
          { project: true, tool: true, model: true },
          (turn) =>
            turn.toolId === toolId &&
            turn.sessionKey === sessionKey &&
            (model === null ? turn.model === null : turn.model === model),
        ),
      }
    })
    .sort((left, right) => (left.model ?? '').localeCompare(right.model ?? '', 'zh-CN'))
}

function workspaceCountParts(item: ReportEvent): {
  readonly workspacePath: string | null
  readonly workspaceName: string | null
  readonly fallbackId: string
} {
  const directoryLabel = item.directory?.label ?? null
  return {
    workspacePath: absoluteDirectoryPath(directoryLabel),
    workspaceName: directoryLabel === null ? null : workspaceDisplayName(directoryLabel),
    fallbackId: eventIdentity(item.event),
  }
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
    usage: attachDuration(toTokenUsage(aggregate([item.event], openAggregate(timeZone))), unsupportedMetric),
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
    options.set(tool.toolId, {
      toolId: tool.toolId,
      displayName: tool.displayName,
      iconKey: tool.iconKey,
      ...(tool.accountingNote === undefined ? {} : { accountingNote: tool.accountingNote }),
    })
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
  duration: DurationContext,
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
        today: usageFrom(
          todays.map((item) => item.event),
          timeZone,
          duration,
          { project: true, tool: false, model: false },
          (turn) => turn.projectId === projectId,
        ).total,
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

function bucketEventsByDay(events: readonly ReportEvent[], timeZone: string): Map<string, ReportEvent[]> {
  const byDay = new Map<string, ReportEvent[]>()
  for (const item of events) {
    const day = statDay(item.event.occurredAt, timeZone)
    const bucket = byDay.get(day)
    if (bucket === undefined) {
      byDay.set(day, [item])
    } else {
      bucket.push(item)
    }
  }
  return byDay
}

function dayOf(item: ReportEvent, timeZone: string): string {
  return statDay(item.event.occurredAt, timeZone)
}

function openAggregate(timeZone: string): { toolId: null; day: null; timeZone: string } {
  return { toolId: null, day: null, timeZone }
}

function toTokenUsage(booked: BookedUsage): Omit<ReportUsage, 'duration'> {
  return {
    input: booked.input,
    output: booked.output,
    cache: booked.cache,
    total: booked.total,
  }
}

function usageFrom(
  eventSlice: readonly StoredEvent[],
  timeZone: string,
  context: DurationContext,
  filters: { readonly project: boolean; readonly tool: boolean; readonly model: boolean },
  match: (turn: PlacedTurnDuration) => boolean,
): ReportUsage {
  const tokenUsage = toTokenUsage(aggregate(eventSlice, openAggregate(timeZone)))
  const turnSlice = selectPlacedTurns(context.turns, context.query, filters, context.excludedDirectories).filter(match)
  const toolIds = [...new Set(eventSlice.map((event) => event.toolId))]
  return attachDuration(tokenUsage, durationMetricForTools(turnSlice, context.tools, toolIds))
}

function byOccurredAtDesc(left: UnassignedItem, right: UnassignedItem): number {
  const compared = right.occurredAt.localeCompare(left.occurredAt)
  return compared === 0 ? left.id.localeCompare(right.id, 'zh-CN') : compared
}
