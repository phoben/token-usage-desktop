import { Select } from 'antd'
import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceArea,
  ReferenceLine,
  Rectangle,
  ResponsiveContainer,
  Cell,
  XAxis,
  YAxis,
  type RectangleProps,
} from 'recharts'
import { trendSliceColor, useLedgerChartTheme } from './chart-theme'
import { formatToken } from './format'
import { ChevronIcon, ToolGlyph } from './icons'
import { SharePercent } from './overview-primitives'
import type { OverviewTrend, OverviewTrendPoint, OverviewTrendSlice } from './present-overview'
import { TokenAmount } from './TokenAmount'
import { TrendColumnHitLayer } from './TrendColumnHitLayer'
import type { ToolIconName } from './types'

export type TrendDimension = 'model' | 'tool'

type UsageTrendChartProps = {
  trend: OverviewTrend
  dimension: TrendDimension
}

type TrendRowBase = {
  readonly day: string
  readonly label: string
  readonly total: number | null
  readonly inRange: boolean
  readonly selected: boolean
}

type TrendRow = TrendRowBase & Record<string, string | number | boolean | null>

type TrendSeries = {
  readonly key: string
  readonly label: string
  readonly color: string
  readonly iconKey: string | null
}

type TrendDetailSlice = {
  readonly key: string
  readonly label: string
  readonly iconKey: string | null
  readonly color: string
  readonly total: number | null
}

const TOP_SERIES = 6
const OTHER_KEY = '__other__'
const BAR_TOP_RADIUS = 4
const IN_RANGE_OPACITY = 1
const OUT_RANGE_OPACITY = 0.45
const DIMMED_OPACITY = 0.28

const dimensionOptions = [
  { value: 'model', label: '按模型' },
  { value: 'tool', label: '按工具' },
] as const

export function UsageTrendDimensionSelect({
  value,
  onChange,
}: {
  value: TrendDimension
  onChange: (dimension: TrendDimension) => void
}): ReactElement {
  return (
    <label className="usage-trend-dimension">
      <Select
        aria-label="趋势维度"
        variant="borderless"
        value={value}
        popupMatchSelectWidth={false}
        options={dimensionOptions.map((option) => ({ value: option.value, label: option.label }))}
        onChange={(next: TrendDimension) => {
          onChange(next)
        }}
        suffixIcon={<ChevronIcon className="h-3.5 w-3.5 rotate-90" />}
      />
    </label>
  )
}

export function UsageTrendChart({ trend, dimension }: UsageTrendChartProps): ReactElement {
  const theme = useLedgerChartTheme()
  const [hoveredDay, setHoveredDay] = useState<string | null>(null)
  const [hoveredSliceKey, setHoveredSliceKey] = useState<string | null>(null)
  const chart = useMemo(() => buildTrendChart(trend.points, dimension), [dimension, trend.points])
  const rows = chart.rows
  const rangeRows = useMemo(() => chart.rows.filter((row) => row.inRange), [chart.rows])
  const hoveredRow = hoveredDay === null ? null : (chart.rows.find((row) => row.day === hoveredDay) ?? null)
  const detail = useMemo(
    () => buildTrendDetail(hoveredRow, rangeRows, chart.series),
    [chart.series, hoveredRow, rangeRows],
  )
  const detailTitle = hoveredRow?.label ?? rangeDetailTitle(trend)
  const detailTotal = detail.total
  const detailSlices = detail.slices
  const hasBars = rows.some((row) => row.total !== null && row.total > 0)
  const rangeBand = useMemo(() => rangeLabels(rows), [rows])
  const peakLabel = trend.peak === null ? null : formatToken(trend.peak)
  const handleHoverDay = useCallback((day: string) => {
    setHoveredSliceKey(null)
    setHoveredDay(day)
  }, [])

  useEffect(() => {
    setHoveredDay(null)
    setHoveredSliceKey(null)
  }, [dimension])

  return (
    <div className="usage-trend ledger-chart">
      <div className="usage-trend-toolbar">
        <span className="usage-trend-caption">{trend.caption}</span>
      </div>
      <div
        className="usage-trend-chart"
        role="img"
        aria-label={`${trend.caption} Token 用量趋势${peakLabel === null ? '' : `，峰值 ${peakLabel}`}`}
        onMouseLeave={() => {
          setHoveredDay(null)
        }}
      >
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={rows} margin={{ top: 8, right: 12, left: 4, bottom: 4 }} barCategoryGap="18%">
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
            {trend.peak !== null ? (
              <ReferenceLine
                y={trend.peak}
                stroke={theme.peak}
                strokeDasharray="5 5"
                strokeWidth={1.5}
                ifOverflow="extendDomain"
              />
            ) : null}
            {trend.extended && rangeBand !== null ? (
              <ReferenceArea
                x1={rangeBand.start}
                x2={rangeBand.end}
                fill={theme.info}
                fillOpacity={0.08}
                strokeOpacity={0}
              />
            ) : null}
            {chart.series.map((series) => (
              <Bar
                key={series.key}
                dataKey={series.key}
                stackId="usage"
                fill={series.color}
                isAnimationActive={false}
                stroke="none"
                shape={stackedBarShape(chart.series, series.key)}
              >
                {rows.map((row) => (
                  <Cell
                    key={`${series.key}-${row.day}`}
                    fill={series.color}
                    fillOpacity={segmentFillOpacity(row, series.key, hoveredDay, hoveredSliceKey)}
                  />
                ))}
              </Bar>
            ))}
            <TrendColumnHitLayer rows={rows} onHoverDay={handleHoverDay} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {!hasBars ? <p className="usage-trend-empty">所选时段内每天尚无完整 Token 统计，回填完成后趋势会显示在这里。</p> : null}
      {detailSlices.length > 0 ? (
        <section className="usage-trend-detail" aria-label={hoveredRow === null ? '范围明细' : '当日明细'}>
          <header className="usage-trend-detail-head">
            <h3 className="usage-trend-detail-title">{detailTitle}</h3>
            <span className="usage-trend-detail-total">
              <TokenAmount value={detailTotal} size="mini" /> Token
            </span>
          </header>
          <div className="usage-trend-composition" role="img" aria-hidden>
            {detailSlices.map((slice) => {
              const share = ratio(slice.total, detailTotal)
              return (
                <span
                  key={slice.key}
                  className="usage-trend-composition-segment"
                  style={{
                    flexGrow: share ?? 0,
                    backgroundColor: slice.color,
                    opacity: compositionSegmentOpacity(slice.key, hoveredSliceKey),
                  }}
                />
              )
            })}
          </div>
          <ul className="usage-trend-cards">
            {detailSlices.map((slice) => {
              const icon = toolIcon(slice.iconKey)
              const active = hoveredSliceKey === slice.key
              return (
                <li key={slice.key}>
                  <button
                    type="button"
                    className={`usage-trend-card${active ? ' is-active' : ''}`}
                    aria-pressed={active}
                    onMouseEnter={() => {
                      setHoveredDay(null)
                      setHoveredSliceKey(slice.key)
                    }}
                    onMouseLeave={() => {
                      setHoveredSliceKey(null)
                    }}
                    onFocus={() => {
                      setHoveredDay(null)
                      setHoveredSliceKey(slice.key)
                    }}
                    onBlur={() => {
                      setHoveredSliceKey(null)
                    }}
                  >
                    <span className="usage-trend-card-mark" style={{ backgroundColor: slice.color }} />
                    <span className="usage-trend-card-body">
                      <span className="usage-trend-card-label">
                        {icon !== null ? <ToolGlyph name={icon} size={14} /> : null}
                        <span className="min-w-0 truncate">{slice.label}</span>
                      </span>
                      <SharePercent value={ratio(slice.total, detailTotal)} emphasize />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

function buildTrendChart(points: readonly OverviewTrendPoint[], dimension: TrendDimension): {
  readonly rows: readonly TrendRow[]
  readonly series: readonly TrendSeries[]
} {
  const totals = new Map<string, { label: string; iconKey: string | null; total: number }>()
  for (const point of points) {
    if (!point.inRange) {
      continue
    }
    for (const slice of slicesForDimension(point, dimension)) {
      if (slice.total === null) {
        continue
      }
      const current = totals.get(slice.key) ?? { label: slice.label, iconKey: slice.iconKey, total: 0 }
      totals.set(slice.key, {
        label: current.label,
        iconKey: current.iconKey ?? slice.iconKey,
        total: current.total + slice.total,
      })
    }
  }
  const ranked = [...totals.entries()]
    .sort((left, right) => compareDesc(left[1].total, right[1].total) || left[1].label.localeCompare(right[1].label, 'zh-CN'))
    .map(([key, item]) => ({ key, label: item.label, iconKey: item.iconKey }))
  const featured = ranked.slice(0, TOP_SERIES)
  const featuredKeys = new Set(featured.map((item) => item.key))
  const hasOther = ranked.length > TOP_SERIES
  const series: TrendSeries[] = [
    ...featured.map((item, index) => ({
      key: item.key,
      label: item.label,
      iconKey: item.iconKey,
      color: trendSliceColor(index),
    })),
    ...(hasOther
      ? [
          {
            key: OTHER_KEY,
            label: '其他',
            iconKey: null,
            color: trendSliceColor(featured.length),
          },
        ]
      : []),
  ]
  const rows = points.map((point) => {
    const values: Record<string, number | null> = {}
    const daySlices = slicesForDimension(point, dimension)
    let otherTotal = 0
    for (const slice of daySlices) {
      if (slice.total === null) {
        continue
      }
      if (featuredKeys.has(slice.key)) {
        values[slice.key] = (values[slice.key] ?? 0) + slice.total
      } else {
        otherTotal += slice.total
      }
    }
    if (hasOther && otherTotal > 0) {
      values[OTHER_KEY] = otherTotal
    }
    for (const item of series) {
      if (values[item.key] === undefined) {
        values[item.key] = null
      }
    }
  return {
      day: point.day,
      label: point.label,
      total: point.total,
      inRange: point.inRange,
      selected: false,
      ...values,
    } satisfies TrendRow
  })
  return { rows, series }
}

function buildTrendDetail(
  hoveredRow: TrendRow | null,
  rangeRows: readonly TrendRow[],
  series: readonly TrendSeries[],
): { readonly slices: readonly TrendDetailSlice[]; readonly total: number | null } {
  const sourceRows = hoveredRow === null ? rangeRows : [hoveredRow]
  const slices = series
    .map((item) => ({
      key: item.key,
      label: item.label,
      iconKey: item.iconKey,
      color: item.color,
      total: sumSeriesInRows(sourceRows, item.key),
    }))
    .filter((item) => item.total !== null && item.total > 0)
  const total = sumRowTotals(sourceRows)
  return { slices, total }
}

function sumSeriesInRows(rows: readonly TrendRow[], key: string): number | null {
  let sum = 0
  let seen = false
  for (const row of rows) {
    const value = row[key]
    if (typeof value !== 'number' || value <= 0) {
      continue
    }
    sum += value
    seen = true
  }
  return seen ? sum : null
}

function sumRowTotals(rows: readonly TrendRow[]): number | null {
  let sum = 0
  let seen = false
  for (const row of rows) {
    if (row.total === null) {
      continue
    }
    sum += row.total
    seen = true
  }
  return seen ? sum : null
}

function rangeDetailTitle(trend: OverviewTrend): string {
  if (trend.rangeStartDay === trend.rangeEndDay) {
    return formatTrendDayLabel(trend.rangeStartDay)
  }
  return `${formatTrendDayLabel(trend.rangeStartDay)} — ${formatTrendDayLabel(trend.rangeEndDay)}`
}

function formatTrendDayLabel(day: string): string {
  const parts = day.split('-')
  if (parts.length !== 3) {
    return day
  }
  return `${String(Number(parts[1]))}月${String(Number(parts[2]))}日`
}

function slicesForDimension(point: OverviewTrendPoint, dimension: TrendDimension): readonly OverviewTrendSlice[] {
  return dimension === 'tool' ? point.tools : point.models
}

function compareDesc(left: number, right: number): number {
  return right - left
}

function stackedBarShape(series: readonly TrendSeries[], seriesKey: string) {
  return function StackedBarShape(props: RectangleProps & { readonly payload?: TrendRow }): ReactElement | null {
    const { payload, x, y, width, height, fill, fillOpacity } = props
    if (
      payload === undefined ||
      x === undefined ||
      y === undefined ||
      width === undefined ||
      height === undefined ||
      height <= 0
    ) {
      return null
    }
    const roundedTop = topSeriesKey(payload, series) === seriesKey
    const segment = series.find((item) => item.key === seriesKey)
    return (
      <Rectangle
        x={x}
        y={y}
        width={width}
        height={height}
        fill={typeof fill === 'string' ? fill : (segment?.color ?? trendSliceColor(0))}
        fillOpacity={typeof fillOpacity === 'number' ? fillOpacity : IN_RANGE_OPACITY}
        stroke="none"
        radius={roundedTop ? [BAR_TOP_RADIUS, BAR_TOP_RADIUS, 0, 0] : [0, 0, 0, 0]}
      />
    )
  }
}

function topSeriesKey(row: TrendRow, series: readonly TrendSeries[]): string | null {
  for (let index = series.length - 1; index >= 0; index -= 1) {
    const item = series[index]
    if (item === undefined) {
      continue
    }
    const value = row[item.key]
    if (typeof value === 'number' && value > 0) {
      return item.key
    }
  }
  return null
}

function segmentFillOpacity(
  row: TrendRow,
  seriesKey: string,
  hoveredDay: string | null,
  hoveredSliceKey: string | null,
): number {
  const base = row.inRange ? IN_RANGE_OPACITY : OUT_RANGE_OPACITY
  if (hoveredSliceKey !== null) {
    return seriesKey === hoveredSliceKey ? IN_RANGE_OPACITY : base * DIMMED_OPACITY
  }
  if (hoveredDay !== null) {
    return row.day === hoveredDay ? IN_RANGE_OPACITY : base * DIMMED_OPACITY
  }
  return base
}

function compositionSegmentOpacity(sliceKey: string, hoveredSliceKey: string | null): number {
  if (hoveredSliceKey === null || hoveredSliceKey === sliceKey) {
    return 1
  }
  return DIMMED_OPACITY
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

function toolIcon(iconKey: string | null): ToolIconName | null {
  if (iconKey === 'codex' || iconKey === 'claude' || iconKey === 'grok' || iconKey === 'cursor') {
    return iconKey
  }
  return null
}

function ratio(part: number | null, whole: number | null): number | null {
  if (part === null || whole === null || whole <= 0) {
    return null
  }
  return part / whole
}
