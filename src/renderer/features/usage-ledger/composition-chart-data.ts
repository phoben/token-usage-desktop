import type { OverviewComposition } from './present-overview'

export type CompositionSlice = {
  readonly key: 'input' | 'output' | 'cache'
  readonly label: string
  readonly value: number
  readonly share: number
}

export function buildCompositionSlices(composition: OverviewComposition): CompositionSlice[] {
  const candidates: CompositionSlice[] = []
  const rows = [
    { key: 'input' as const, label: '输入', value: composition.input, share: composition.inputShare },
    { key: 'output' as const, label: '输出', value: composition.output, share: composition.outputShare },
    { key: 'cache' as const, label: '缓存命中', value: composition.cache, share: composition.cacheShare },
  ]
  let total = 0
  for (const row of rows) {
    if (row.value === null || row.value <= 0) {
      continue
    }
    total += row.value
    candidates.push({
      key: row.key,
      label: row.label,
      value: row.value,
      share: row.share ?? 0,
    })
  }
  if (total <= 0) {
    return []
  }
  return candidates.map((item) => ({
    ...item,
    share: item.share > 0 ? item.share : item.value / total,
  }))
}