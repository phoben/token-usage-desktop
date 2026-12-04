export type BackfillToolProgress = {
  readonly toolId: string
  readonly displayName: string
  readonly iconKey: string
  readonly todayIndexed: number
  readonly todayTotal: number
  readonly historyIndexed: number
  readonly historyTotal: number
}

export type BackfillProgress = {
  readonly waveId: string
  readonly tools: readonly BackfillToolProgress[]
}

export function isBackfillToolProgress(value: unknown): value is BackfillToolProgress {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const record = value as Record<string, unknown>
  return (
    typeof record.toolId === 'string' &&
    record.toolId.length > 0 &&
    typeof record.displayName === 'string' &&
    typeof record.iconKey === 'string' &&
    isCount(record.todayIndexed) &&
    isCount(record.todayTotal) &&
    isCount(record.historyIndexed) &&
    isCount(record.historyTotal) &&
    record.todayIndexed <= record.todayTotal &&
    record.historyIndexed <= record.historyTotal
  )
}

export function isBackfillProgress(value: unknown): value is BackfillProgress {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const record = value as Record<string, unknown>
  return typeof record.waveId === 'string' && record.waveId.length > 0 && Array.isArray(record.tools) && record.tools.every(isBackfillToolProgress)
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

export function backfillHasPending(progress: BackfillProgress): boolean {
  return progress.tools.some((tool) => toolRowPending(tool))
}

export function overallBackfillRatio(tools: readonly BackfillToolProgress[]): number {
  let indexed = 0
  let total = 0
  for (const tool of tools) {
    indexed += tool.todayIndexed + tool.historyIndexed
    total += tool.todayTotal + tool.historyTotal
  }
  if (total <= 0) {
    return 0
  }
  return indexed / total
}

function toolRowPending(tool: BackfillToolProgress): boolean {
  const total = tool.todayTotal + tool.historyTotal
  if (total <= 0) {
    return false
  }
  return tool.todayIndexed + tool.historyIndexed < total
}
