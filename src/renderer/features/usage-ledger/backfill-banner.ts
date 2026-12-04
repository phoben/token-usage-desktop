import {
  backfillHasPending,
  overallBackfillRatio,
  type BackfillProgress,
  type BackfillToolProgress,
} from '@shared/contracts/backfill-progress'

export const backfillDismissStorageKey = 'ledger-backfill-banner-dismissed'

export type BackfillBannerRow = {
  readonly toolId: string
  readonly displayName: string
  readonly iconKey: string
  readonly ratio: number
}

export type BackfillBannerModel = {
  readonly waveId: string
  readonly title: string
  readonly rows: readonly BackfillBannerRow[]
  readonly overallRatio: number
  readonly overallPercent: string
}

export function presentBackfillBanner(progress: BackfillProgress | null, dismissedWaveId: string | null): BackfillBannerModel | null {
  if (progress === null || !backfillHasPending(progress) || dismissedWaveId === progress.waveId) {
    return null
  }
  const rows = progress.tools.filter(toolRowPending).map(toRow)
  if (rows.length === 0) {
    return null
  }
  const overallRatio = overallBackfillRatio(progress.tools)
  return {
    waveId: progress.waveId,
    title: '建立账本',
    rows,
    overallRatio,
    overallPercent: `${String(Math.round(overallRatio * 100))}%`,
  }
}

function toolRowPending(tool: BackfillToolProgress): boolean {
  const total = tool.todayTotal + tool.historyTotal
  if (total <= 0) {
    return false
  }
  return tool.todayIndexed + tool.historyIndexed < total
}

function toRow(tool: BackfillToolProgress): BackfillBannerRow {
  const total = tool.todayTotal + tool.historyTotal
  return {
    toolId: tool.toolId,
    displayName: tool.displayName,
    iconKey: tool.iconKey,
    ratio: total <= 0 ? 0 : (tool.todayIndexed + tool.historyIndexed) / total,
  }
}
