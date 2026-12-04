import { unassignedWorkspaceKey } from '@shared/unassigned-workspace'
import type { AssignmentRecord } from './types'

export type AssignmentWorkspaceRow = {
  readonly id: string
  readonly workspace: string | null
  readonly workspacePath: string | null
  readonly sessionLabel: string | null
  readonly recordCount: number
  readonly hidden: boolean
  readonly partiallyHidden: boolean
  readonly eventIds: readonly string[]
  readonly input: number | null
  readonly output: number | null
  readonly cache: number | null
  readonly durationMs: number | null
  readonly durationUnsupported: boolean
  readonly total: number | null
}

export function workspaceGroupKey(record: AssignmentRecord): string {
  return unassignedWorkspaceKey({
    workspacePath: record.workspacePath,
    workspaceName: record.workspace,
    fallbackId: record.id,
  })
}

export function aggregateAssignmentRecords(records: readonly AssignmentRecord[]): AssignmentWorkspaceRow[] {
  const grouped = new Map<string, AssignmentRecord[]>()
  for (const record of records) {
    const key = workspaceGroupKey(record)
    const bucket = grouped.get(key)
    if (bucket === undefined) {
      grouped.set(key, [record])
    } else {
      bucket.push(record)
    }
  }
  return [...grouped.entries()]
    .map(([id, items]) => toWorkspaceRow(id, items))
    .sort((left, right) => {
      const leftTotal = amount(left.total)
      const rightTotal = amount(right.total)
      if (leftTotal !== null && rightTotal !== null && leftTotal !== rightTotal) {
        return rightTotal - leftTotal
      }
      if (leftTotal === null && rightTotal !== null) {
        return 1
      }
      if (leftTotal !== null && rightTotal === null) {
        return -1
      }
      const leftName = left.workspace ?? left.workspacePath ?? ''
      const rightName = right.workspace ?? right.workspacePath ?? ''
      return leftName.localeCompare(rightName, 'zh-CN')
    })
}

export function removeAssignedWorkspaces(
  records: readonly AssignmentRecord[],
  selectedWorkspaceIds: ReadonlySet<string>,
): readonly AssignmentRecord[] {
  if (selectedWorkspaceIds.size === 0) {
    return records
  }
  return records.filter((record) => !selectedWorkspaceIds.has(workspaceGroupKey(record)))
}

export function markWorkspacesHidden(
  records: readonly AssignmentRecord[],
  selectedWorkspaceIds: ReadonlySet<string>,
): readonly AssignmentRecord[] {
  if (selectedWorkspaceIds.size === 0) {
    return records
  }
  return records.map((record) =>
    selectedWorkspaceIds.has(workspaceGroupKey(record)) ? { ...record, hidden: true } : record,
  )
}

export function eventIdsForWorkspaceSelection(
  records: readonly AssignmentRecord[],
  selectedWorkspaceIds: ReadonlySet<string>,
): readonly string[] {
  const ids: string[] = []
  for (const row of aggregateAssignmentRecords(records)) {
    if (!selectedWorkspaceIds.has(row.id)) {
      continue
    }
    ids.push(...row.eventIds)
  }
  return ids
}

function toWorkspaceRow(id: string, records: AssignmentRecord[]): AssignmentWorkspaceRow {
  const sorted = [...records].sort((left, right) => left.occurredAt.localeCompare(right.occurredAt))
  const hiddenCount = records.filter((record) => record.hidden).length
  return {
    id,
    workspace: records[0]?.workspace ?? null,
    workspacePath: records[0]?.workspacePath ?? null,
    sessionLabel: firstSessionLabel(sorted),
    recordCount: records.length,
    hidden: hiddenCount === records.length,
    partiallyHidden: hiddenCount > 0 && hiddenCount < records.length,
    eventIds: sorted.map((record) => record.id),
    input: sumField(records, 'input'),
    output: sumField(records, 'output'),
    cache: sumField(records, 'cache'),
    durationMs: sumField(records, 'durationMs'),
    durationUnsupported: records.some((record) => record.durationUnsupported === true),
    total: sumField(records, 'total'),
  }
}

function firstSessionLabel(records: readonly AssignmentRecord[]): string | null {
  for (const record of records) {
    const label = present(record.sessionLabel)
    if (label !== null) {
      return label
    }
  }
  return null
}

function sumField(records: readonly AssignmentRecord[], field: 'input' | 'output' | 'cache' | 'durationMs' | 'total'): number | null {
  let total = 0
  let sawKnown = false
  for (const record of records) {
    const value = record[field]
    if (value === null || !Number.isFinite(value)) {
      return null
    }
    sawKnown = true
    total += value
  }
  return sawKnown ? total : null
}

function amount(value: number | null): number | null {
  if (value === null || !Number.isFinite(value) || value === 0) {
    return null
  }
  return value
}

function present(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length === 0 ? null : trimmed
}
