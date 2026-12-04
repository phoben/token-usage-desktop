export const TREND_STACK_LAYER_COUNT = 7
export const TREND_STACK_VALUE_PREFIX = '__stack'
export const TREND_STACK_KEY_SUFFIX = 'Key'
export const TREND_MIN_SEGMENT_SHARE = 0.05
export const TREND_MIN_SEGMENT_HEIGHT_PX = 6

export type TrendStackSegment = {
  readonly key: string
  readonly value: number
}

/** Smallest segments render at the bottom; largest on top so the top radius lands on a tall slice. */
export function sortTrendStackSegments(segments: readonly TrendStackSegment[]): TrendStackSegment[] {
  return [...segments].sort((left, right) => left.value - right.value || left.key.localeCompare(right.key))
}

/** Boost thin slices then renormalize so the stacked bar still matches the day total on the axis. */
export function visualStackValues(values: readonly number[], dayTotal: number, minShare = TREND_MIN_SEGMENT_SHARE): number[] {
  if (values.length === 0 || dayTotal <= 0) {
    return []
  }
  const minValue = dayTotal * minShare
  const boosted = values.map((value) => Math.max(value, minValue))
  const sum = boosted.reduce((left, right) => left + right, 0)
  if (sum <= 0) {
    return [...values]
  }
  return boosted.map((value) => (value / sum) * dayTotal)
}

export function stackLayerValueKey(layer: number): string {
  return `${TREND_STACK_VALUE_PREFIX}${String(layer)}`
}

export function stackLayerSeriesKey(layer: number): string {
  return `${TREND_STACK_VALUE_PREFIX}${String(layer)}${TREND_STACK_KEY_SUFFIX}`
}

export function topStackLayerIndex(row: Readonly<Record<string, string | number | boolean | null>>): number {
  for (let layer = TREND_STACK_LAYER_COUNT - 1; layer >= 0; layer -= 1) {
    const value = row[stackLayerValueKey(layer)]
    if (typeof value === 'number' && value > 0) {
      return layer
    }
  }
  return -1
}