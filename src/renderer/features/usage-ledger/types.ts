export type UsageTotals = {
  input: number | null
  output: number | null
  cache: number | null
  durationMs: number | null
  durationUnsupported?: boolean
  total: number | null
}

export type ToolEntry = {
  name: string
  model: string
  input: number
  output: number
  cache: number
}

export type ProjectRow = {
  id: string
  name: string
  sub: string
  tools: ToolEntry[]
}

export type AssignmentRecord = {
  id: string
  name: string
  tool: string
  model: string
  workspace: string | null
  workspacePath: string | null
  sessionLabel: string | null
  statDay: string
  occurredAt: string
  hidden: boolean
  input: number | null
  output: number | null
  cache: number | null
  durationMs: number | null
  durationUnsupported?: boolean
  total: number | null
  assignedTo: string | null
}

export type DateKey = 'today' | 'yesterday' | 'week' | 'month' | 'calendar-month' | 'custom'

export type LedgerKind = 'group' | 'project' | 'workspace' | 'tool' | 'session' | 'model' | 'note'

export type ToolIconName = 'codex' | 'claude' | 'grok' | 'cursor'

export type LedgerRecord = {
  key: string
  kind: LedgerKind
  name: string
  detail: string | null
  detailPlacement: 'block' | 'inline'
  toolIcon: ToolIconName | null
  paddingLeft: number
  totals: UsageTotals | null
  children?: LedgerRecord[]
}

export type LedgerView = {
  records: LedgerRecord[]
  totals: UsageTotals | null
  pendingInScope: boolean
  ledgerTitle: string
  firstColumnTitle: string
  totalLabel: string
  exclusionNote: string | null
  reportMessage: string | null
  emptyMessage: string | null
}
