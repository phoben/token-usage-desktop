import { sumApplicable, type Metric } from './metric'

export function combineDurations(parts: readonly Metric[]): Metric {
  if (parts.length === 0) {
    return { state: 'unsupported' }
  }
  let sawUnknown = false
  const known: Metric[] = []
  for (const part of parts) {
    if (part.state === 'unsupported') {
      continue
    }
    if (part.state === 'unknown') {
      sawUnknown = true
      continue
    }
    known.push(part)
  }
  if (known.length > 0) {
    return sumApplicable(known)
  }
  if (sawUnknown) {
    return { state: 'unknown' }
  }
  return { state: 'unsupported' }
}