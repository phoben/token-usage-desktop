import { useMemo, type ReactElement } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useLedgerChartTheme } from './chart-theme'
import { formatToken } from './format'
import { TokenAmount } from './TokenAmount'
import type { OverviewTrend } from './present-overview'

type UsageTrendChartProps = {
  trend: OverviewTrend
}

type TrendRow = {
  readonly label: string
  readonly total: number | null
  readonly inRange: boolean
}

export function UsageTrendChart({ trend }: UsageTrendChartProps): ReactElement {
  const theme = useLedgerChartTheme()
  const rows = useMemo(
    () =>
      trend.points.map(
        (point): TrendRow => ({
          label: point.label,
          total: point.total,
          inRange: point.inRange,
        }),
      ),
    [trend.points],
  )
  const hasLine = rows.some((point) => point.total !== null)
  const rangeBand = useMemo(() => rangeLabels(rows), [rows])
  const gradientId = 'usage-trend-fill'

  return (
    <div className="usage-trend ledger-chart">
      <div className="usage-trend-meta">
        <div>
          <span className="usage-trend-kicker">每日 Token 总量</span>
          <span className="usage-trend-peak">
            峰值 {trend.peak === null ? '—' : <TokenAmount value={trend.peak} size="mini" />}
          </span>
        </div>
        <span className="usage-trend-range">{trend.caption}</span>
      </div>
      <div className="usage-trend-chart" role="img" aria-label={`${trend.caption} Token 用量趋势`}>
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={rows} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={theme.info} stopOpacity={0.38} />
                <stop offset="100%" stopColor={theme.info} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke={theme.border} strokeDasharray="3 6" />
            <XAxis
              dataKey="label"
              tick={{ fill: theme.meta, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              minTickGap={24}
            />
            <YAxis
              tick={{ fill: theme.meta, fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              width={52}
              tickFormatter={(value: number) => formatToken(value)}
            />
            <Tooltip content={<TrendTooltip />} cursor={{ stroke: theme.info, strokeOpacity: 0.28, strokeWidth: 1 }} />
            {trend.extended && rangeBand !== null ? (
              <ReferenceArea
                x1={rangeBand.start}
                x2={rangeBand.end}
                fill={theme.info}
                fillOpacity={0.08}
                strokeOpacity={0}
              />
            ) : null}
            <Area
              type="monotone"
              dataKey="total"
              stroke={theme.info}
              strokeWidth={3}
              fill={`url(#${gradientId})`}
              connectNulls={false}
              dot={{ r: 3.5, fill: theme.surface, stroke: theme.info, strokeWidth: 2 }}
              activeDot={{ r: 5, fill: theme.surface, stroke: theme.info, strokeWidth: 2.5 }}
              isAnimationActive
              animationDuration={520}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {!hasLine ? <p className="usage-trend-empty">所选时段内每天尚无完整 Token 统计，回填完成后趋势会显示在这里。</p> : null}
    </div>
  )
}

function TrendTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean
  payload?: readonly { value?: number | null }[]
  label?: string | number
}): ReactElement | null {
  if (active !== true || payload === undefined || payload.length === 0) {
    return null
  }
  const value = payload[0]?.value ?? null
  return (
    <div className="ledger-chart-tooltip">
      <span className="ledger-chart-tooltip-label">{String(label ?? '')}</span>
      <span className="ledger-chart-tooltip-value">
        {value === null || !Number.isFinite(value) ? '—' : (
          <>
            <TokenAmount value={value} size="mini" /> Token
          </>
        )}
      </span>
    </div>
  )
}

function rangeLabels(rows: readonly TrendRow[]): { readonly start: string; readonly end: string } | null {
  const inRange = rows.filter((row) => row.inRange)
  const first = inRange[0]
  const last = inRange[inRange.length - 1]
  if (first === undefined || last === undefined) {
    return null
  }
  return { start: first.label, end: last.label }
}