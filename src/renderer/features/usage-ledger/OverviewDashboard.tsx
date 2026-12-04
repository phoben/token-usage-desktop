import type { ReactElement, ReactNode } from 'react'
import { groupFilterId } from './scope-filter'
import { projectMarkColor } from './sidebar-layout'
import { TokenAmount } from './TokenAmount'
import { ToolGlyph } from './icons'
import { CompositionPieChart } from './CompositionPieChart'
import { FlowCount, SharePercent } from './overview-primitives'
import { RankResizeHandle, useOverviewRankColumns } from './resizable-table'
import type { OverviewSegment, OverviewView } from './present-overview'
import { UsageTrendChart } from './UsageTrendChart'
import type { ToolIconName } from './types'

type OverviewDashboardProps = {
  view: OverviewView
  dateLabel: string
  pendingCount: number
  onSelectScope: (filterId: string) => void
  onOpenAssignment: () => void
}

export function OverviewDashboard({
  view,
  dateLabel,
  pendingCount,
  onSelectScope,
  onOpenAssignment,
}: OverviewDashboardProps): ReactElement {
  if (!view.hasData) {
    return (
      <section className="overview-empty" aria-label="用量概览">
        <p className="overview-empty-title">当前范围还没有可汇总的用量</p>
        <p className="overview-empty-copy">调整日期或工具筛选后重试；历史来源仍在回填时，稍后会出现汇总。</p>
      </section>
    )
  }

  return (
    <section className="overview-dash" aria-label="用量概览看板">
      <div className="overview-dash-grid">
        <Panel
          className="overview-panel-full"
          title="用量趋势"
          hint={view.trend.caption}
          aside={
            pendingCount > 0 ? (
              <PendingChip count={pendingCount} total={view.unassignedTotal} onOpen={onOpenAssignment} />
            ) : null
          }
        >
          <UsageTrendChart trend={view.trend} />
        </Panel>

        <Panel className="overview-panel-span-2 overview-panel-hero" title="今日脉搏" hint={dateLabel}>
          <div className="overview-pulse">
            <div className="overview-pulse-metric">
              <span className="overview-panel-kicker">今日 Token</span>
              <TokenAmount value={view.allToday} tone="info" size="metric" missingTitle="今日尚无完整统计" />
            </div>
            <div className="overview-pulse-divider" aria-hidden />
            <div className="overview-pulse-metric">
              <span className="overview-panel-kicker">占当前范围</span>
              <SharePercent value={view.todayShareOfRange} emphasize />
            </div>
            <div className="overview-pulse-bar" aria-hidden>
              <span className="overview-pulse-fill" style={{ width: `${barWidth(view.todayShareOfRange)}%` }} />
            </div>
          </div>
          <p className="overview-panel-foot">今日用量相对所选日期范围内总 Token 的占比，用于观察近期活跃度。</p>
        </Panel>

        <Panel title="Token 构成" hint="输入 / 输出 / 缓存">
          <CompositionPieChart composition={view.composition} />
        </Panel>

        <Panel className="overview-panel-span-2" title="分组占比" hint="点击跳转">
          <SegmentList
            items={view.groups}
            emptyLabel="还没有分组数据"
            barColor={(item) => projectMarkColor(item.label)}
            onSelect={(item) => {
              onSelectScope(groupFilterId(item.id))
            }}
          />
        </Panel>

        <Panel title="工具分布" hint="按 Token 总量">
          <SegmentList
            items={view.tools}
            emptyLabel="当前范围没有工具记录"
            barColor={() => 'var(--info)'}
            iconFor={toolIconFor}
          />
        </Panel>

        <Panel className="overview-panel-span-2" title="仓库排行" hint={`Top ${String(view.projects.length)}`}>
          <RankTable
            items={view.projects}
            onSelect={(item) => {
              onSelectScope(item.id)
            }}
          />
        </Panel>

        <Panel title="今日活跃仓库" hint="按今日 Token">
          <SegmentList
            items={view.todayLeaders}
            emptyLabel="今日还没有仓库产生用量"
            barColor={(item) => projectMarkColor(item.label)}
            metric="today"
            onSelect={(item) => {
              onSelectScope(item.id)
            }}
          />
        </Panel>
      </div>
    </section>
  )
}

function PendingChip({
  count,
  total,
  onOpen,
}: {
  count: number
  total: number | null
  onOpen: () => void
}): ReactElement {
  return (
    <button type="button" className="overview-pending-chip" onClick={onOpen}>
      <span className="overview-pending-chip-title">待归属</span>
      <span className="overview-pending-chip-count">
        <FlowCount value={count} />
      </span>
      <TokenAmount value={total} size="mini" />
    </button>
  )
}

function Panel({
  title,
  hint,
  actionLabel,
  onAction,
  aside,
  className,
  children,
}: {
  title: string
  hint?: string
  actionLabel?: string
  onAction?: () => void
  aside?: ReactNode
  className?: string
  children: ReactNode
}): ReactElement {
  return (
    <article className={`overview-panel${className !== undefined ? ` ${className}` : ''}`}>
      <header className="overview-panel-head">
        <div>
          <h2 className="overview-panel-title">{title}</h2>
          {hint !== undefined ? <p className="overview-panel-hint">{hint}</p> : null}
        </div>
        <div className="overview-panel-head-side">
          {aside}
          {actionLabel !== undefined && onAction !== undefined ? (
            <button type="button" className="overview-panel-action" onClick={onAction}>
              {actionLabel}
            </button>
          ) : null}
        </div>
      </header>
      <div className="overview-panel-body">{children}</div>
    </article>
  )
}

function SegmentList({
  items,
  emptyLabel,
  barColor,
  iconFor,
  metric = 'total',
  onSelect,
}: {
  items: readonly OverviewSegment[]
  emptyLabel: string
  barColor: (item: OverviewSegment) => string
  iconFor?: (item: OverviewSegment) => ToolIconName | null
  metric?: 'total' | 'today'
  onSelect?: (item: OverviewSegment) => void
}): ReactElement {
  if (items.length === 0) {
    return <p className="overview-muted">{emptyLabel}</p>
  }
  return (
    <ul className="overview-segments">
      {items.map((item) => {
        const value = metric === 'today' ? item.today : item.total
        const share = metric === 'today' ? ratio(item.today, sumToday(items)) : item.share
        const icon = iconFor?.(item) ?? null
        const body = (
          <>
            <div className="overview-segment-top">
              <span className="overview-segment-label">
                {icon !== null ? <ToolGlyph name={icon} size={16} /> : null}
                <span className="min-w-0 truncate">{item.label}</span>
              </span>
              <span className="overview-segment-value">
                <TokenAmount value={value} size="mini" />
                <SharePercent value={share} />
              </span>
            </div>
            {item.meta !== null ? <span className="overview-segment-meta">{item.meta}</span> : null}
            <span className="overview-bar-track" aria-hidden>
              <span
                className="overview-bar-fill"
                style={{ width: `${barWidth(share)}%`, backgroundColor: barColor(item) }}
              />
            </span>
          </>
        )
        if (onSelect === undefined) {
          return (
            <li key={item.id} className="overview-segment">
              {body}
            </li>
          )
        }
        return (
          <li key={item.id}>
            <button type="button" className="overview-segment overview-segment-button" onClick={() => onSelect(item)}>
              {body}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function RankTable({
  items,
  onSelect,
}: {
  items: readonly OverviewSegment[]
  onSelect: (item: OverviewSegment) => void
}): ReactElement {
  const { gridTemplateColumns, onResizeStart } = useOverviewRankColumns()
  const rankStyle = { gridTemplateColumns } as const

  return (
    <div className="overview-rank">
      <div className="overview-rank-head" style={rankStyle} aria-hidden>
        <span className="overview-rank-head-cell overview-rank-head-index">
          #
          <RankResizeHandle columnKey="index" onResizeStart={onResizeStart} />
        </span>
        <span className="overview-rank-head-cell">
          仓库
          <RankResizeHandle columnKey="name" onResizeStart={onResizeStart} />
        </span>
        <span className="overview-rank-head-cell">
          分组
          <RankResizeHandle columnKey="meta" onResizeStart={onResizeStart} />
        </span>
        <span className="overview-rank-head-cell">
          范围 Token
          <RankResizeHandle columnKey="total" onResizeStart={onResizeStart} />
        </span>
        <span className="overview-rank-head-cell">
          占比
          <RankResizeHandle columnKey="share" onResizeStart={onResizeStart} />
        </span>
        <span className="overview-rank-head-cell">
          今日
          <RankResizeHandle columnKey="today" onResizeStart={onResizeStart} />
        </span>
      </div>
      <ul className="overview-rank-body">
        {items.map((item, index) => (
          <li key={item.id}>
            <button type="button" className="overview-rank-row" style={rankStyle} onClick={() => onSelect(item)}>
              <span className="overview-rank-index">{String(index + 1).padStart(2, '0')}</span>
              <span className="overview-rank-name truncate">{item.label}</span>
              <span className="overview-rank-meta truncate">{item.meta ?? '—'}</span>
              <span className="overview-rank-total">
                <TokenAmount value={item.total} size="mini" />
              </span>
              <SharePercent value={item.share} />
              <span className="overview-rank-today">
                <TokenAmount value={item.today} size="mini" missingTitle="今日暂无" />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function toolIconFor(item: OverviewSegment): ToolIconName | null {
  if (item.iconKey === 'codex' || item.iconKey === 'claude') {
    return item.iconKey
  }
  return null
}

function barWidth(share: number | null): number {
  if (share === null) {
    return 0
  }
  return Math.max(4, Math.round(share * 100))
}

function ratio(part: number | null, whole: number | null): number | null {
  if (part === null || whole === null || whole <= 0) {
    return null
  }
  return part / whole
}

function sumToday(items: readonly OverviewSegment[]): number | null {
  let sum = 0
  let seen = false
  for (const item of items) {
    if (item.today === null) {
      continue
    }
    sum += item.today
    seen = true
  }
  return seen ? sum : null
}