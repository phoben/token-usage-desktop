import type { UsageComponents } from './event'
import { sumApplicable, type Metric } from './metric'

export type BookedUsage = {
  readonly input: Metric
  readonly output: Metric
  readonly cache: Metric
  readonly total: Metric
  readonly incomplete: boolean
  readonly knownInputSubtotal: number | null
}

export function account(usage: UsageComponents): BookedUsage {
  const inputParts = [usage.uncachedInput, usage.cacheRead, usage.cacheWrite]
  const input = sumApplicable(inputParts)
  const output = usage.output
  const cache = usage.cacheRead
  return {
    input,
    output,
    cache,
    total: totalOf(input, output),
    incomplete: [usage.uncachedInput, usage.cacheRead, usage.cacheWrite, usage.output].some(
      (part) => part.state === 'unknown',
    ),
    knownInputSubtotal: knownSubtotal(inputParts),
  }
}

function totalOf(input: Metric, output: Metric): Metric {
  if (input.state === 'known' && output.state === 'known') {
    return { state: 'known', value: input.value + output.value }
  }
  if (input.state === 'unknown' || output.state === 'unknown') {
    return { state: 'unknown' }
  }
  return { state: 'unsupported' }
}

function knownSubtotal(parts: readonly Metric[]): number | null {
  let total = 0
  let sawKnown = false
  for (const part of parts) {
    if (part.state !== 'known') {
      continue
    }
    sawKnown = true
    total += part.value
  }
  return sawKnown ? total : null
}
