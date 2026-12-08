import type { LedgerStatus } from './ledger-status'
import type { ToolSourceStatus } from './source-status'
import type { ScanMode } from './scan-interval'
import type { ProjectGroupLayoutPatch } from './project-groups'
import type { ReportQuery, ReportSessionNode, SessionListRequest, UnassignedItem, UnassignedListRequest, UsageReport } from './usage-report'
import type { UpdateCheckSource, UpdateSnapshot } from './update-state'

/** 单次归属 / 屏蔽 IPC 允许携带的事件数上限。待归属按工作区聚合后常超过百条。 */
export const MAX_ASSIGNMENT_EVENT_IDS = 10_000

export type AssignmentRequest = {
  readonly eventIds: readonly string[]
  readonly projectId: string
  readonly remember: boolean
}

export type SuppressUnassignedRequest = {
  readonly eventIds: readonly string[]
}

export type ExportResult = {
  readonly fileName: string
}

export type ShareImageRequest = {
  readonly bytes: Uint8Array
  readonly fileName: string
}

export type DesktopApi = {
  window: {
    minimize: () => Promise<void>
    toggleMaximize: () => Promise<void>
    close: () => Promise<void>
    isShown: () => Promise<boolean>
    isActive: () => Promise<boolean>
    readState: () => Promise<{
      readonly bounds: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
      readonly projectFilter: string
      readonly startDay: string
      readonly endDay: string
      readonly expandedKeys: readonly string[]
    } | null>
    saveState: (state: {
      readonly projectFilter: string
      readonly startDay: string
      readonly endDay: string
      readonly expandedKeys: readonly string[]
    }) => Promise<void>
    setBackground: (theme: 'light' | 'dark') => Promise<void>
    openRepository: () => Promise<void>
  }
  report: {
    query: (request: ReportQuery) => Promise<UsageReport>
    sessions: (request: SessionListRequest) => Promise<readonly ReportSessionNode[]>
    unassigned: (request: UnassignedListRequest) => Promise<readonly UnassignedItem[]>
    assign: (request: AssignmentRequest) => Promise<void>
    suppress: (request: SuppressUnassignedRequest) => Promise<void>
    export: (request: ReportQuery) => Promise<ExportResult | null>
    saveImage: (request: ShareImageRequest) => Promise<ExportResult | null>
  }
  scan: {
    onStatus: (listener: (status: LedgerStatus) => void) => () => void
    onUpdated: (listener: () => void) => () => void
    readStatus: () => Promise<LedgerStatus | null>
    readSources: () => Promise<readonly ToolSourceStatus[]>
    refreshNow: () => Promise<void>
  }
  groups: {
    create: (name: string) => Promise<string>
    delete: (groupId: string) => Promise<void>
    applyLayout: (patch: ProjectGroupLayoutPatch) => Promise<void>
  }
  settings: {
    readStartup: () => Promise<boolean>
    setStartup: (enabled: boolean) => Promise<boolean>
    readScanMode: () => Promise<ScanMode>
    setScanMode: (mode: ScanMode) => Promise<ScanMode>
    readExcludedDirectories: () => Promise<readonly string[]>
    setExcludedDirectories: (directories: readonly string[]) => Promise<readonly string[]>
    chooseExcludedDirectories: () => Promise<readonly string[]>
  }
  update: {
    state: () => Promise<UpdateSnapshot>
    check: (source: UpdateCheckSource) => Promise<void>
    install: () => Promise<void>
    onChanged: (listener: (snapshot: UpdateSnapshot) => void) => () => void
  }
}
