export type Metric =
  | { readonly state: 'known'; readonly value: number }
  | { readonly state: 'unknown' }
  | { readonly state: 'unsupported' }

export function known(value: number): Metric {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error('用量必须是非负整数')
  }
  return { state: 'known', value }
}

export const unknownMetric: Metric = { state: 'unknown' }

export const unsupportedMetric: Metric = { state: 'unsupported' }

export function metricValue(metric: Metric): number | null {
  return metric.state === 'known' ? metric.value : null
}

export function sumApplicable(parts: readonly Metric[]): Metric {
  let total = 0
  let sawKnown = false
  for (const part of parts) {
    if (part.state === 'unknown') {
      return unknownMetric
    }
    if (part.state === 'unsupported') {
      continue
    }
    sawKnown = true
    total += part.value
  }
  if (!sawKnown) {
    return unsupportedMetric
  }
  return { state: 'known', value: total }
}
