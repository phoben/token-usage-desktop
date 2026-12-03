import type { ReportQuery, UsageReport } from './usage-report'

export type AssignmentRequest = {
  readonly eventIds: readonly string[]
  readonly projectId: string
  readonly remember: boolean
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
  }
}
