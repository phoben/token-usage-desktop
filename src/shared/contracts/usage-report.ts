export type ReportMetric =
  | { readonly state: 'known'; readonly value: number }
  | { readonly state: 'unknown' }
  | { readonly state: 'unsupported' }

export type ReportUsage = {
  readonly input: ReportMetric
  readonly output: ReportMetric
  readonly cache: ReportMetric
  readonly total: ReportMetric
}

export type ReportQuery = {
  readonly projectId: string | null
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

export type ReportToolNode = {
  readonly toolId: string
  readonly toolName: string
  readonly iconKey: string | null
  readonly usage: ReportUsage
  readonly models: readonly ReportModelNode[]
}

export type ReportDirectory = {
  readonly directoryKey: string
  readonly label: string
}

export type ReportProjectNode = {
  readonly projectId: string
  readonly projectName: string
  readonly usage: ReportUsage
  readonly tools: readonly ReportToolNode[]
  readonly directories?: readonly ReportDirectory[]
}

export type UnassignedItem = {
  readonly id: string
  readonly toolId: string
  readonly toolName: string
  readonly model: string | null
  readonly usage: ReportUsage
}

export type ReportToolOption = {
  readonly toolId: string
  readonly displayName: string
  readonly iconKey: string
}

export type ReportProjectReference = {
  readonly projectId: string
  readonly name: string
  readonly today: ReportMetric
}

export type UsageReport = {
  readonly projectsInScope: readonly ReportProjectNode[]
  readonly unassigned: readonly UnassignedItem[]
  readonly totals: ReportUsage
  readonly unassignedUsage: ReportUsage
  readonly unassignedEventCount: number
  readonly tools: readonly ReportToolOption[]
  readonly models: readonly string[]
  readonly projectReferences: readonly ReportProjectReference[]
  readonly allToday: ReportMetric
  readonly timeZone: string
}
