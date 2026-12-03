import type { ReportQuery, UsageReport } from './usage-report'

export type AssignmentRequest = {
  readonly eventIds: readonly string[]
  readonly projectId: string
  readonly remember: boolean
}

export type ExportResult = {
  readonly fileName: string
}

export type DesktopApi = {
  window: {
    minimize: () => Promise<void>
    toggleMaximize: () => Promise<void>
    close: () => Promise<void>
  }
  report: {
    query: (request: ReportQuery) => Promise<UsageReport>
    assign: (request: AssignmentRequest) => Promise<void>
    export: (request: ReportQuery) => Promise<ExportResult | null>
  }
  settings: {
    readStartup: () => Promise<boolean>
    setStartup: (enabled: boolean) => Promise<boolean>
  }
}
