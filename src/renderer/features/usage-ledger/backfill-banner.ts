import type { BackfillProgress, BackfillToolProgress } from '@shared/contracts/backfill-progress'

export const backfillDismissStorageKey = 'ledger-backfill-banner-dismissed'

export type BackfillBannerRow = {
  readonly toolId: string
  readonly displayName: string
  readonly iconKey: string
  readonly label: string
  readonly ratio: number
}

export type BackfillBannerModel = {
  readonly title: string
  readonly detail: string
  readonly rows: readonly BackfillBannerRow[]
}

export function backfillHasPending(progress: BackfillProgress): boolean {
  return progress.tools.some((tool) => tool.todayIndexed < tool.todayTotal || tool.historyIndexed < tool.historyTotal)
}

export function presentBackfillBanner(progress: BackfillProgress | null, dismissedWaveId: string | null): BackfillBannerModel | null {
  if (progress === null || !backfillHasPending(progress) || dismissedWaveId === progress.waveId) {
    return null
  }
  const rows = progress.tools.filter((tool) => tool.todayTotal + tool.historyTotal > 0).map(toRow)
  if (rows.length === 0) {
    return null
  }
  const todayPending = progress.tools.some((tool) => tool.todayIndexed < tool.todayTotal)
  return {
    title: '正在建立本机用量账本',
    detail: todayPending ? '正在读取今日记录' : '今日用量已可查看；较早记录仍在补入。',
    rows,
  }
}

function toRow(tool: BackfillToolProgress): BackfillBannerRow {
  const total = tool.todayTotal + tool.historyTotal
  return {
    toolId: tool.toolId,
    displayName: tool.displayName,
    iconKey: tool.iconKey,
    label: `今日 ${String(tool.todayIndexed)}/${String(tool.todayTotal)} · 较早记录 ${String(tool.historyIndexed)}/${String(tool.historyTotal)}`,
    ratio: total <= 0 ? 0 : (tool.todayIndexed + tool.historyIndexed) / total,
  }
}
