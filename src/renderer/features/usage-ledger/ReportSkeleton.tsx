import type { ReactElement } from 'react'

export function MetricStripSkeleton(): ReactElement {
  return (
    <section
      className="ledger-skeleton-strip grid grid-cols-5 overflow-hidden rounded-[10px] border border-[var(--line)] bg-[var(--surface)] max-[1200px]:grid-cols-3 max-[900px]:grid-cols-2"
      aria-hidden
    >
      {Array.from({ length: 5 }, (_, index) => (
        <div
          key={index}
          className="metric-cell min-w-0 border-[var(--line)] border-r px-5 py-5 last:border-r-0 max-[1200px]:border-b max-[1200px]:last:border-b-0"
        >
          <div className="ledger-skeleton ledger-skeleton-label mb-3" />
          <div className="ledger-skeleton ledger-skeleton-metric mb-2.5" />
          <div className="ledger-skeleton ledger-skeleton-foot" />
        </div>
      ))}
    </section>
  )
}

export function OverviewDashboardSkeleton(): ReactElement {
  return (
    <section className="overview-dash" aria-hidden>
      <div className="overview-dash-grid">
        <SkeletonPanel className="overview-panel-full" height={280} />
        <SkeletonPanel className="overview-panel-span-2 overview-panel-hero" height={148} />
        <SkeletonPanel height={220} />
        <SkeletonPanel className="overview-panel-span-2" height={220} />
        <SkeletonPanel height={220} />
        <SkeletonPanel className="overview-panel-span-2" height={240} />
        <SkeletonPanel height={220} />
      </div>
    </section>
  )
}

export function ScopeTrendSkeleton(): ReactElement {
  return (
    <section className="scope-trend" aria-hidden>
      <article className="overview-panel overview-panel-full">
        <header className="overview-panel-head">
          <div className="ledger-skeleton ledger-skeleton-panel-title" />
          <div className="ledger-skeleton ledger-skeleton-panel-hint" />
        </header>
        <div className="overview-panel-body">
          <div className="ledger-skeleton ledger-skeleton-chart" style={{ height: 280 }} />
        </div>
      </article>
    </section>
  )
}

export function LedgerTableSkeleton(): ReactElement {
  return (
    <section className="overflow-hidden rounded-[10px] border border-[var(--line)] bg-[var(--surface)]" aria-hidden>
      <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-3">
        <div className="ledger-skeleton ledger-skeleton-title" />
        <div className="ledger-skeleton h-8 w-8 rounded-lg" />
      </div>
      <div className="ledger-skeleton-table-head">
        {['24%', '14%', '14%', '14%', '14%', '14%'].map((width, index) => (
          <div key={index} className="ledger-skeleton" style={{ width }} />
        ))}
      </div>
      <ul className="ledger-skeleton-table-body">
        {Array.from({ length: 7 }, (_, index) => (
          <li key={index} className="ledger-skeleton-table-row">
            <div className="ledger-skeleton" style={{ width: `${48 - index * 3}%` }} />
            <div className="ledger-skeleton ledger-skeleton-cell" />
            <div className="ledger-skeleton ledger-skeleton-cell" />
            <div className="ledger-skeleton ledger-skeleton-cell" />
          </li>
        ))}
      </ul>
    </section>
  )
}

function SkeletonPanel({
  className,
  height,
}: {
  className?: string
  height: number
}): ReactElement {
  return (
    <article className={`overview-panel${className !== undefined ? ` ${className}` : ''}`}>
      <header className="overview-panel-head">
        <div className="ledger-skeleton ledger-skeleton-panel-title" />
        <div className="ledger-skeleton ledger-skeleton-panel-hint" />
      </header>
      <div className="overview-panel-body">
        <div className="ledger-skeleton ledger-skeleton-chart" style={{ height }} />
      </div>
    </article>
  )
}