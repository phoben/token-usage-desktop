const hourMs = 3_600_000

export type DurationClockParts =
  | { readonly kind: 'ms'; readonly ms: number }
  | { readonly kind: 'clock'; readonly hours: number; readonly minutes: number; readonly seconds: number }

export function durationClockParts(ms: number): DurationClockParts {
  if (ms < 1000) {
    return { kind: 'ms', ms }
  }
  const totalSeconds = Math.floor(ms / 1000)
  const seconds = totalSeconds % 60
  const totalMinutes = Math.floor(totalSeconds / 60)
  const minutes = totalMinutes % 60
  const hours = Math.floor(totalMinutes / 60)
  return { kind: 'clock', hours, minutes, seconds }
}

export function formatDurationMetric(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) {
    return '—'
  }
  const hours = ms / hourMs
  return `${hours.toFixed(1)}小时`
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) {
    return '—'
  }
  if (ms < 1000) {
    return `${String(ms)} 毫秒`
  }
  const totalSeconds = Math.floor(ms / 1000)
  const seconds = totalSeconds % 60
  const totalMinutes = Math.floor(totalSeconds / 60)
  const minutes = totalMinutes % 60
  const hours = Math.floor(totalMinutes / 60)
  if (hours > 0) {
    return seconds > 0 ? `${String(hours)} 时 ${String(minutes)} 分 ${String(seconds)} 秒` : `${String(hours)} 时 ${String(minutes)} 分`
  }
  if (minutes > 0) {
    return seconds > 0 ? `${String(minutes)} 分 ${String(seconds)} 秒` : `${String(minutes)} 分`
  }
  return `${String(seconds)} 秒`
}
