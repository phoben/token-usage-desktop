import NumberFlow from '@number-flow/react'
import type { ReactElement } from 'react'
import { formatDuration, formatDurationMetric } from './format-duration'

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
      <span aria-hidden>
        {size === 'metric' ? <MetricDurationFlow ms={value} /> : <span className={flowClass}>{label}</span>}
      </span>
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

function sizeClass(size: DurationAmountProps['size']): string {
  if (size === 'metric') {
    return 'font-mono text-[clamp(18px,2.05vw,29px)] leading-none tracking-[-0.045em]'
  }
  if (size === 'mini') {
    return 'font-mono text-[10px] leading-tight tracking-[-0.04em] text-[var(--muted)]'
  }
  return 'font-mono text-xs font-medium tracking-[-0.02em]'
}
