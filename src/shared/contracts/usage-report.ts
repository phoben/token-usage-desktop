import type { ReportGroupReference, SidebarGroupEntry } from './project-groups'

export type ReportMetric =
  | { readonly state: 'known'; readonly value: number }
  | { readonly state: 'unknown' }
  | { readonly state: 'unsupported' }

export type ReportUsage = {
  readonly input: ReportMetric
  readonly output: ReportMetric
  readonly cache: ReportMetric
  readonly total: ReportMetric
  readonly duration: ReportMetric
}

export type ReportQuery = {
  readonly projectId: string | null
  readonly groupId: string | null
  readonly toolId: string | null
  readonly model: string | null
  readonly startDay: string
  readonly endDay: string
  readonly today: string
  readonly timeZone: string
}

export type ReportModelNode = {
  readonly model: string | null
  readonly usage: ReportUsage
}

export type ReportSessionNode = {
  readonly sessionKey: string
  readonly startedAt: string | null
  readonly timeLabel: string
  readonly label: string
  readonly usage: ReportUsage
  readonly models: readonly ReportModelNode[]
}

export type ReportToolNode = {
  readonly toolId: string
  readonly toolName: string
  readonly iconKey: string | null
  readonly usage: ReportUsage
  readonly sessionCount: number
  readonly sessions: readonly ReportSessionNode[]
}

export type SessionListRequest = {
  readonly query: ReportQuery
  readonly projectId: string
  readonly directoryKey: string
  readonly toolId: string
}

export type ReportDirectory = {
  readonly directoryKey: string
  readonly label: string
}

export type ReportWorkspaceNode = {
  readonly directoryKey: string
  readonly name: string
  readonly usage: ReportUsage
  readonly tools: readonly ReportToolNode[]
}

export type ReportProjectNode = {
  readonly projectId: string
  readonly projectName: string
  readonly usage: ReportUsage
  readonly tools: readonly ReportToolNode[]
  readonly workspaces: readonly ReportWorkspaceNode[]
  readonly directories?: readonly ReportDirectory[]
}

export type UnassignedItem = {
  readonly id: string
  readonly toolId: string
  readonly toolName: string
  readonly model: string | null
  readonly workspaceName: string | null
  readonly workspacePath: string | null
  readonly sessionLabel: string | null
  readonly occurredAt: string
  readonly statDay: string
  readonly hidden: boolean
  readonly usage: ReportUsage
}

export type UnassignedListRequest = {
  readonly query: ReportQuery
  readonly includeHidden: boolean
}

export type ReportToolOption = {
  readonly toolId: string
  readonly displayName: string
  readonly iconKey: string
  readonly accountingNote?: string
}

export type ReportProjectReference = {
  readonly projectId: string
  readonly name: string
  readonly today: ReportMetric
  readonly remoteUrl: string | null
  readonly ownerName: string | null
  readonly authorName: string | null
  readonly authorEmail: string | null
  readonly branchName: string | null
  readonly workspaceLabels: readonly string[]
  readonly excludedWorkspaceLabels: readonly string[]
}

export type OmittedWorkspace = {
  readonly label: string
  readonly excludedBy: string
}

export type ReportDailyTrendSlice = {
  readonly key: string
  readonly label: string
  readonly iconKey: string | null
  readonly total: ReportMetric
  readonly duration: ReportMetric
}

export type ReportDailyTrendPoint = {
  readonly day: string
  readonly total: ReportMetric
  readonly duration: ReportMetric
  readonly tools: readonly ReportDailyTrendSlice[]
  readonly models: readonly ReportDailyTrendSlice[]
}

export type ReportDailyTrend = {
  readonly startDay: string
  readonly endDay: string
  readonly rangeStartDay: string
  readonly rangeEndDay: string
  readonly points: readonly ReportDailyTrendPoint[]
}

export type ReportDailyLedgerEntry = {
  readonly day: string
  readonly projectId: string | null
  readonly projectName: string
  readonly toolId: string
  readonly toolName: string
  readonly iconKey: string | null
  readonly model: string | null
  readonly usage: ReportUsage
}

export type UsageReport = {
  readonly projectsInScope: readonly ReportProjectNode[]
  readonly unassigned: readonly UnassignedItem[]
  readonly totals: ReportUsage
  readonly unassignedUsage: ReportUsage
  readonly unassignedEventCount: number
  readonly unassignedWorkspaceCount: number
  readonly toolDistribution: readonly ReportToolNode[]
  readonly tools: readonly ReportToolOption[]
  readonly models: readonly string[]
  readonly projectReferences: readonly ReportProjectReference[]
  readonly groupReferences: readonly ReportGroupReference[]
  readonly sidebarLayout: readonly SidebarGroupEntry[]
  readonly omittedWorkspaces: readonly OmittedWorkspace[]
  readonly allToday: ReportMetric
  readonly dailyTrend: ReportDailyTrend
  readonly dailyLedger: readonly ReportDailyLedgerEntry[]
  readonly timeZone: string
}

