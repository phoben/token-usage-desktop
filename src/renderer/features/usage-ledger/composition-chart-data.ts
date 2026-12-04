import type { OverviewComposition } from './present-overview'

export type CompositionSlice = {
  readonly key: 'input' | 'output' | 'cache'
  readonly label: string
  readonly value: number
  readonly share: number
}

export function buildCompositionSlices(composition: OverviewComposition): CompositionSlice[] {
  const uncachedInput = uncachedInputAmount(composition.input, composition.cache)
  const rows = [
    { key: 'input' as const, label: '输入', value: uncachedInput, share: composition.inputShare },
    { key: 'output' as const, label: '输出', value: composition.output, share: composition.outputShare },
    { key: 'cache' as const, label: '缓存命中', value: composition.cache, share: composition.cacheShare },
  ]
  const candidates: CompositionSlice[] = []
  let pieTotal = 0
  for (const row of rows) {
    if (row.value === null || row.value <= 0) {
      continue
    }
    pieTotal += row.value
    candidates.push({
      key: row.key,
      label: row.label,
      value: row.value,
      share: row.share ?? 0,
    })
  }
  if (pieTotal <= 0) {
    return []
  }
  return candidates.map((item) => ({
    ...item,
    share: item.share > 0 ? item.share : item.value / pieTotal,
  }))
}

/** 饼图只展示互不重叠的三段：非缓存输入、缓存命中、输出。 */
function uncachedInputAmount(input: number | null, cache: number | null): number | null {
  if (input === null || input <= 0) {
    return null
  }
  if (cache === null || cache <= 0) {
    return input
  }
  return Math.max(0, input - cache)
}