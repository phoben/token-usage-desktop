import type { ReactElement } from 'react'

export function SharePercent({ value, emphasize = false }: { value: number | null; emphasize?: boolean }): ReactElement {
  if (value === null) {
    return <span className="overview-share">—</span>
  }
  const percent = Math.round(value * 1000) / 10
  return <span className={`overview-share${emphasize ? ' overview-share-em' : ''}`}>{percent.toLocaleString('zh-CN')}%</span>
}