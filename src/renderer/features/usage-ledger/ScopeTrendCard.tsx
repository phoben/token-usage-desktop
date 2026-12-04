import { useState, type ReactElement, type ReactNode } from 'react'
import type { OverviewTrend } from './present-overview'
import { UsageTrendChart, UsageTrendDimensionSelect, type TrendDimension } from './UsageTrendChart'

type ScopeTrendCardProps = {
  trend: OverviewTrend
}

export function ScopeTrendCard({ trend }: ScopeTrendCardProps): ReactElement {
  const [dimension, setDimension] = useState<TrendDimension>('model')
  return (
    <section className="scope-trend" aria-label="用量趋势">
      <Panel
        className="overview-panel-full"
        title="用量趋势"
        aside={<UsageTrendDimensionSelect value={dimension} onChange={setDimension} />}
      >
        <UsageTrendChart trend={trend} dimension={dimension} />
      </Panel>
    </section>
  )
}

function Panel({
  title,
  aside,
  className,
  children,
}: {
  title: string
  aside?: ReactNode
  className?: string
  children: ReactNode
}): ReactElement {
  return (
    <article className={`overview-panel${className !== undefined ? ` ${className}` : ''}`}>
      <header className="overview-panel-head">
        <h2 className="overview-panel-title">{title}</h2>
        <div className="overview-panel-head-side">{aside}</div>
      </header>
      <div className="overview-panel-body">{children}</div>
    </article>
  )
}