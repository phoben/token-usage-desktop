import NumberFlow from '@number-flow/react'
import type { ReactElement } from 'react'
import { durationClockParts, formatDuration, formatDurationMetric } from './format-duration'

type DurationAmountProps = {
  value: number | null
  unsupported?: boolean
  size?: 'metric' | 'cell' | 'mini'
}

const flowClass = 'token-amount-flow'

export function DurationAmount({ value, unsupported = false, size = 'cell' }: DurationAmountProps): ReactElement {
  if (unsupported) {
    return (
      <span className={sizeClass(size)} title="该工具不提供回合耗时">
        不适用
      </span>
    )
  }
  if (value === null || !Number.isFinite(value)) {
    return (
      <span className={sizeClass(size)} title="耗时未知">
        —
      </span>
    )
  }

  const label = size === 'metric' ? formatDurationMetric(value) : formatDuration(value)
  return (
    <span className={`${sizeClass(size)} whitespace-nowrap text-inherit`} title={`${String(value)} 毫秒`} aria-label={label}>
      <span aria-hidden>{size === 'metric' ? <MetricDurationFlow ms={value} /> : <ClockDurationFlow ms={value} />}</span>
    </span>
  )
}

function MetricDurationFlow({ ms }: { ms: number }): ReactElement {
  return (
    <NumberFlow
      className={flowClass}
      value={ms / 3_600_000}
      format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
      suffix="小时"
      respectMotionPreference
    />
  )
}

function ClockDurationFlow({ ms }: { ms: number }): ReactElement {
  const parts = durationClockParts(ms)
  if (parts.kind === 'ms') {
    return (
      <>
        <NumberFlow className={flowClass} value={parts.ms} format={{ maximumFractionDigits: 0 }} respectMotionPreference />
        {' 毫秒'}
      </>
    )
  }

  const { hours, minutes, seconds } = parts
  if (hours > 0) {
    return (
      <>
        <NumberFlow className={flowClass} value={hours} format={{ maximumFractionDigits: 0 }} respectMotionPreference />
        {' 时 '}
        <NumberFlow className={flowClass} value={minutes} format={{ maximumFractionDigits: 0 }} respectMotionPreference />
        {' 分'}
        {seconds > 0 ? (
          <>
            {' '}
            <NumberFlow className={flowClass} value={seconds} format={{ maximumFractionDigits: 0 }} respectMotionPreference />
            {' 秒'}
          </>
        ) : null}
      </>
    )
  }
  if (minutes > 0) {
    return (
      <>
        <NumberFlow className={flowClass} value={minutes} format={{ maximumFractionDigits: 0 }} respectMotionPreference />
        {' 分'}
        {seconds > 0 ? (
          <>
            {' '}
            <NumberFlow className={flowClass} value={seconds} format={{ maximumFractionDigits: 0 }} respectMotionPreference />
            {' 秒'}
          </>
        ) : null}
      </>
    )
  }
  return <NumberFlow className={flowClass} value={seconds} format={{ maximumFractionDigits: 0 }} respectMotionPreference suffix=" 秒" />
}

function sizeClass(size: DurationAmountProps['size']): string {
  if (size === 'metric') {
    return 'font-mono text-[clamp(18px,2.05vw,29px)] leading-none tracking-[-0.045em]'
  }
  if (size === 'mini') {
    return 'font-mono text-[10px] leading-tight tracking-[-0.04em] text-[var(--muted)]'
  }
  return 'font-mono text-xs font-medium tracking-[-0.02em]'
}