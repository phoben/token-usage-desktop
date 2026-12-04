import NumberFlow from '@number-flow/react'
import type { ReactElement } from 'react'

const flowClass = 'token-amount-flow'

export function SharePercent({ value, emphasize = false }: { value: number | null; emphasize?: boolean }): ReactElement {
  if (value === null) {
    return <span className="overview-share">—</span>
  }
  const percent = Math.round(value * 1000) / 10
  return (
    <span className={`overview-share${emphasize ? ' overview-share-em' : ''}`} aria-label={`${percent.toLocaleString('zh-CN')}%`}>
      <span aria-hidden>
        <NumberFlow
          className={flowClass}
          value={percent}
          locales="zh-CN"
          format={{ minimumFractionDigits: 0, maximumFractionDigits: 1 }}
          suffix="%"
          respectMotionPreference
        />
      </span>
    </span>
  )
}

export function FlowCount({ value, className }: { value: number; className?: string }): ReactElement {
  return (
    <NumberFlow
      className={className ?? flowClass}
      value={value}
      locales="zh-CN"
      format={{ maximumFractionDigits: 0 }}
      respectMotionPreference
    />
  )
}