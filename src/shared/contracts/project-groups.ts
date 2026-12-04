import type { ReportMetric } from './usage-report'

export const DEFAULT_GROUP_ID = 'default' as const

export type SidebarProjectEntry = {
  readonly projectId: string
  readonly name: string
  readonly today: ReportMetric
}

export type SidebarGroupEntry = {
  readonly groupId: string
  readonly name: string
  readonly today: ReportMetric
  readonly builtIn: boolean
  readonly projects: readonly SidebarProjectEntry[]
}

export type ReportGroupReference = {
  readonly groupId: string
  readonly name: string
  readonly today: ReportMetric
  readonly builtIn: boolean
}

export type ProjectGroupLayoutPatch = {
  readonly groups: readonly {
    readonly groupId: string
    readonly projectIds: readonly string[]
  }[]
}
