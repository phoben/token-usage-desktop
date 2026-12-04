import type { ReportMetric, ReportQuery } from '../../../shared/contracts/usage-report'
import type { DurationCapability, ToolDescriptor } from '../ingestion/types'
import { combineDurations } from './duration-account'
import { known, unsupportedMetric, type Metric } from './metric'
import { statDay } from './aggregate'
import type { StoredTurnDuration } from './turn-duration'
import type { ReportEvent } from './report'
import { isInsideDirectory } from '../../directory-exclusion'

export type PlacedTurnDuration = StoredTurnDuration & {
  readonly projectId: string | null
  readonly projectName: string | null
  readonly directoryKey: string | null
  readonly directoryLabel: string | null
}

type SessionPlacement = {
  readonly projectId: string | null
  readonly projectName: string | null
  readonly directoryKey: string | null
  readonly directoryLabel: string | null
}

export function placeTurnDurations(events: readonly ReportEvent[], turns: readonly StoredTurnDuration[]): PlacedTurnDuration[] {
  const placement = sessionPlacements(events)
  return turns.map((turn) => {
    const session = placement.get(sessionIdentity(turn.toolId, turn.sessionKey))
    return {
      ...turn,
      projectId: session?.projectId ?? null,
      projectName: session?.projectName ?? null,
      directoryKey: session?.directoryKey ?? null,
      directoryLabel: session?.directoryLabel ?? null,
    }
  })
}

export function selectPlacedTurns(
  turns: readonly PlacedTurnDuration[],
  query: ReportQuery,
  filters: { readonly project: boolean; readonly tool: boolean; readonly model: boolean },
  excludedDirectories?: readonly string[],
): PlacedTurnDuration[] {
  return turns.filter((turn) => {
    const day = statDay(turn.endedAt, query.timeZone)
    if (day < query.startDay || day > query.endDay) {
      return false
    }
    if (filters.project && query.projectId !== null && turn.projectId !== query.projectId) {
      return false
    }
    if (filters.tool && query.toolId !== null && turn.toolId !== query.toolId) {
      return false
    }
    if (filters.model && query.model !== null && turn.model !== query.model) {
      return false
    }
    if (isExcludedWorkspace(turn.directoryLabel, excludedDirectories)) {
      return false
    }
    if (turn.projectId === null && query.projectId !== null && filters.project) {
      return false
    }
    return true
  })
}

export function durationMetricForTools(
  turns: readonly PlacedTurnDuration[],
  tools: readonly ToolDescriptor[],
  toolIds: readonly string[],
): ReportMetric {
  const capability = capabilityForTools(tools, toolIds)
  if (capability === 'unsupported') {
    return unsupportedMetric
  }
  if (turns.length === 0) {
    return known(0)
  }
  return combineDurations(turns.map((turn) => turn.duration))
}

export function capabilityForTools(tools: readonly ToolDescriptor[], toolIds: readonly string[]): DurationCapability {
  const ids = toolIds.length === 0 ? tools.map((tool) => tool.toolId) : [...new Set(toolIds)]
  let sawRecorded = false
  let sawUnsupported = false
  for (const toolId of ids) {
    const capability = tools.find((tool) => tool.toolId === toolId)?.durationCapability ?? 'unsupported'
    if (capability === 'recorded-turn') {
      sawRecorded = true
    } else {
      sawUnsupported = true
    }
  }
  if (sawRecorded && sawUnsupported) {
    return 'recorded-turn'
  }
  return sawRecorded ? 'recorded-turn' : 'unsupported'
}

export function attachDuration(usage: { readonly input: Metric; readonly output: Metric; readonly cache: Metric; readonly total: Metric }, duration: ReportMetric) {
  return { ...usage, duration }
}

function sessionPlacements(events: readonly ReportEvent[]): Map<string, SessionPlacement> {
  const placements = new Map<string, SessionPlacement>()
  for (const item of events) {
    const session = item.session
    if (session === null || session === undefined || session.sessionKey.length === 0) {
      continue
    }
    const key = sessionIdentity(item.event.toolId, session.sessionKey)
    if (placements.has(key)) {
      continue
    }
    placements.set(key, {
      projectId: item.projectId,
      projectName: item.projectName,
      directoryKey: item.directory?.directoryKey ?? null,
      directoryLabel: item.directory?.label ?? null,
    })
  }
  return placements
}

function sessionIdentity(toolId: string, sessionKey: string): string {
  return `${toolId}\u0000${sessionKey}`
}

function isExcludedWorkspace(label: string | null, directories: readonly string[] | undefined): boolean {
  if (label === null || directories === undefined || directories.length === 0) {
    return false
  }
  return directories.some((directory) => isInsideDirectory(directory, label))
}