import type { MessagePort } from 'node:worker_threads'
import type { AssignmentRequest, SuppressUnassignedRequest } from '../../../shared/contracts/desktop-api'
import type { ProjectGroupLayoutPatch } from '../../../shared/contracts/project-groups'
import { isBackfillProgress, type BackfillProgress } from '../../../shared/contracts/backfill-progress'
import { isLedgerStatus, type LedgerStatus } from '../../../shared/contracts/ledger-status'
import type { ScanActivity } from '../../../shared/contracts/scan-activity'
import type { ReportQuery, UnassignedListRequest } from '../../../shared/contracts/usage-report'

export type LedgerRequest =
  | { readonly id: number; readonly type: 'open'; readonly userData: string }
  | { readonly id: number; readonly type: 'query'; readonly query: ReportQuery; readonly excludedDirectories: readonly string[] }
  | {
      readonly id: number
      readonly type: 'unassigned'
      readonly request: UnassignedListRequest
      readonly excludedDirectories: readonly string[]
    }
  | {
      readonly id: number
      readonly type: 'export'
      readonly query: ReportQuery
      readonly excludedDirectories: readonly string[]
      readonly exportedAt: string
    }
  | { readonly id: number; readonly type: 'assign'; readonly request: AssignmentRequest }
  | { readonly id: number; readonly type: 'suppress'; readonly request: SuppressUnassignedRequest }
  | { readonly id: number; readonly type: 'group-create'; readonly name: string }
  | { readonly id: number; readonly type: 'group-delete'; readonly groupId: string }
  | { readonly id: number; readonly type: 'group-layout'; readonly patch: ProjectGroupLayoutPatch }
  | { readonly id: number; readonly type: 'interval'; readonly intervalMs: number }
  | { readonly id: number; readonly type: 'collection-active'; readonly active: boolean }
  | { readonly id: number; readonly type: 'ui-visible'; readonly visible: boolean }
  | {
      readonly id: number
      readonly type: 'sessions'
      readonly request: import('../../../shared/contracts/usage-report').SessionListRequest
      readonly excludedDirectories: readonly string[]
    }
  | { readonly id: number; readonly type: 'summary' }
  | { readonly id: number; readonly type: 'sources'; readonly excludedDirectories: readonly string[] }
  | { readonly id: number; readonly type: 'start' }
  | { readonly id: number; readonly type: 'refresh' }
  | { readonly id: number; readonly type: 'settle' }
  | { readonly id: number; readonly type: 'stop' }

export type LedgerPortMessage = { readonly type: 'parse-port'; readonly port: MessagePort }

export type LedgerResponse = { readonly id: number; readonly ok: true; readonly value?: unknown } | { readonly id: number; readonly ok: false; readonly error: string }

export type LedgerNotice =
  | { readonly type: 'activity'; readonly activity: ScanActivity }
  | { readonly type: 'status'; readonly status: LedgerStatus }
  | { readonly type: 'updated' }
  | { readonly type: 'backfill'; readonly progress: BackfillProgress }
  | { readonly type: 'round-idle' }

export function isLedgerNotice(value: unknown): value is LedgerNotice {
  if (typeof value !== 'object' || value === null || !('type' in value)) {
    return false
  }
  const record = value as { type?: unknown; activity?: unknown; progress?: unknown }
  if (record.type === 'activity') {
    return record.activity === 'idle' || record.activity === 'scanning' || record.activity === 'writing'
  }
  if (record.type === 'status') {
    return isLedgerStatus((record as { status?: unknown }).status)
  }
  if (record.type === 'updated') {
    return true
  }
  if (record.type === 'round-idle') {
    return true
  }
  return record.type === 'backfill' && isBackfillProgress(record.progress)
}
