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
import type { OverviewTrend, OverviewTrendPoint, OverviewTrendSlice } from './present-overview'
import { DurationAmount } from './DurationAmount'
import { TokenAmount } from './TokenAmount'
import { TrendColumnHitLayer, type TrendColumnHoverAnchor } from './TrendColumnHitLayer'
import { normalizeToolIconKey } from './tool-icon'
import {
  sortTrendStackSegments,
  stackLayerSeriesKey,
  stackLayerValueKey,
  TREND_MIN_SEGMENT_HEIGHT_PX,
  TREND_STACK_LAYER_COUNT,
  topStackLayerIndex,
  visualStackValues,
} from './trend-stack-layout'

export type TrendDimension = 'model' | 'tool'

type UsageTrendChartProps = {
  trend: OverviewTrend
  dimension: TrendDimension
}

type TrendRowBase = {
  readonly day: string
  readonly label: string
  readonly total: number | null
  readonly durationMs: number | null
  readonly durationUnsupported: boolean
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
  readonly total: number
  readonly durationMs: number | null
  readonly durationUnsupported: boolean
}

const TOP_SERIES = 6
const OTHER_KEY = '__other__'
const BAR_TOP_RADIUS = 7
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
  const [hoverAnchor, setHoverAnchor] = useState<TrendColumnHoverAnchor | null>(null)
  const chart = useMemo(() => buildTrendChart(trend.points, dimension), [dimension, trend.points])
  const rows = chart.rows
  const hoveredRow = hoveredDay === null ? null : (chart.rows.find((row) => row.day === hoveredDay) ?? null)
  const inRangePoints = useMemo(() => trend.points.filter((point) => point.inRange), [trend.points])
  const hoveredPoint = hoveredDay === null ? null : (trend.points.find((point) => point.day === hoveredDay) ?? null)
  const detail = useMemo(
    () => buildTrendDetail(hoveredPoint, inRangePoints, chart.series, dimension),
    [chart.series, dimension, hoveredPoint, inRangePoints],
  )
  const detailTitle = hoveredRow?.label ?? '范围构成'
  const detailTotal = detail.total
  const detailSlices = detail.slices
  const hasBars = rows.some((row) => row.total !== null && row.total > 0)
  const rangeBand = useMemo(() => rangeLabels(rows), [rows])
  const peakLabel = trend.peak === null ? null : formatToken(trend.peak)
  const handleHoverDay = useCallback((day: string, anchor: TrendColumnHoverAnchor) => {
    setHoveredSliceKey(null)
    setHoveredDay(day)
    setHoverAnchor(anchor)
  }, [])

  const clearColumnHover = useCallback(() => {
    setHoveredDay(null)
    setHoverAnchor(null)
  }, [])

  useEffect(() => {
    clearColumnHover()
    setHoveredSliceKey(null)
  }, [clearColumnHover, dimension])

  return (
    <div className="usage-trend ledger-chart">
      <div
        className="usage-trend-chart"
        role="img"
        aria-label={`用量趋势 Token 用量${peakLabel === null ? '' : `，峰值 ${peakLabel}`}`}
        onMouseLeave={clearColumnHover}
      >
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={rows} margin={{ top: 8, right: 12, left: 4, bottom: 4 }} barCategoryGap="18%">
            <CartesianGrid vertical={false} stroke={theme.border} strokeDasharray="3 6" />
            <XAxis
              dataKey="day"
              tick={{ fill: theme.meta, fontSize: 11 }}
              tickFormatter={(day: string) => rows.find((row) => row.day === day)?.label ?? day}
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
            {chart.stackLayers.map((layer) => (
              <Bar
                key={layer}
                dataKey={stackLayerValueKey(layer)}
                stackId="usage"
                isAnimationActive={false}
                stroke="none"
                shape={stackedBarShape(layer, chart.colorByKey)}
              >
                {rows.map((row) => {
                  const seriesKey = row[stackLayerSeriesKey(layer)]
                  const color =
                    typeof seriesKey === 'string' ? (chart.colorByKey.get(seriesKey) ?? trendSliceColor(0)) : trendSliceColor(0)
                  return (
                    <Cell
                      key={`${String(layer)}-${row.day}`}
                      fill={color}
                      fillOpacity={segmentFillOpacity(
                        row,
                        typeof seriesKey === 'string' ? seriesKey : '',
                        hoveredDay,
                        hoveredSliceKey,
                      )}
                    />
                  )
                })}
              </Bar>
            ))}
            <TrendColumnHitLayer rows={rows} onHoverDay={handleHoverDay} onHoverEnd={clearColumnHover} />
          </BarChart>
        </ResponsiveContainer>
        {hoveredRow !== null && hoverAnchor !== null ? (
          <UsageTrendHoverTooltip row={hoveredRow} anchor={hoverAnchor} />
        ) : null}
      </div>
      {!hasBars ? <p className="usage-trend-empty">所选时段内每天尚无完整 Token 统计，回填完成后趋势会显示在这里。</p> : null}
      {detailSlices.length > 0 ? (
        <section className="usage-trend-detail" aria-label={hoveredRow === null ? '范围明细' : '当日明细'}>
          <header className="usage-trend-detail-head">
            <h3 className={`usage-trend-detail-title${hoveredRow === null ? ' usage-trend-detail-kicker' : ''}`}>{detailTitle}</h3>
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
              const icon = normalizeToolIconKey(slice.iconKey)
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
                        {icon !== null ? <ToolGlyph iconKey={icon} size={14} /> : null}
                        <span className="min-w-0 truncate">{slice.label}</span>
                      </span>
                      <span className="usage-trend-card-metrics">
                        <span className="usage-trend-card-metric">
                          <TokenAmount value={slice.total} size="mini" />
                          <span className="usage-trend-card-metric-suffix">Token</span>
                        </span>
                        <DurationAmount value={slice.durationMs} unsupported={slice.durationUnsupported} size="mini" />
                      </span>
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
  readonly stackLayers: readonly number[]
  readonly colorByKey: ReadonlyMap<string, string>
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
  const colorByKey = new Map(series.map((item) => [item.key, item.color]))
  const stackLayers = [...Array.from({ length: TREND_STACK_LAYER_COUNT }, (_, index) => index)]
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
    const segments = sortTrendStackSegments(
      series
        .map((item) => {
          const value = values[item.key]
          return typeof value === 'number' && value > 0 ? { key: item.key, value } : null
        })
        .filter((item): item is { key: string; value: number } => item !== null),
    )
    const dayTotal =
      segments.reduce((sum, segment) => sum + segment.value, 0) ||
      (point.total !== null && point.total > 0 ? point.total : 0)
    const visualValues = visualStackValues(
      segments.map((segment) => segment.value),
      dayTotal,
    )
    const stackFields: Record<string, string | number | null> = {}
    for (let layer = 0; layer < TREND_STACK_LAYER_COUNT; layer += 1) {
      const segment = segments[layer]
      const visualValue = visualValues[layer]
      if (segment === undefined || visualValue === undefined || visualValue <= 0) {
        stackFields[stackLayerValueKey(layer)] = null
        stackFields[stackLayerSeriesKey(layer)] = null
        continue
      }
      stackFields[stackLayerValueKey(layer)] = visualValue
      stackFields[stackLayerSeriesKey(layer)] = segment.key
    }
    return {
      day: point.day,
      label: point.label,
      total: point.total,
      durationMs: point.durationMs,
      durationUnsupported: point.durationUnsupported,
      inRange: point.inRange,
      selected: false,
      ...values,
      ...stackFields,
    } satisfies TrendRow
  })
  return { rows, series, stackLayers, colorByKey }
}

function buildTrendDetail(
  hoveredPoint: OverviewTrendPoint | null,
  rangePoints: readonly OverviewTrendPoint[],
  series: readonly TrendSeries[],
  dimension: TrendDimension,
): { readonly slices: readonly TrendDetailSlice[]; readonly total: number | null } {
  const sourcePoints = hoveredPoint === null ? rangePoints : [hoveredPoint]
  const featuredKeys = new Set(series.filter((item) => item.key !== OTHER_KEY).map((item) => item.key))
  const hasOther = series.some((item) => item.key === OTHER_KEY)
  const buckets = new Map<
    string,
  { readonly total: number; readonly durations: readonly Pick<OverviewTrendSlice, 'durationMs' | 'durationUnsupported'>[] }
  >()

  for (const point of sourcePoints) {
    for (const slice of slicesForDimension(point, dimension)) {
      if (slice.total === null || slice.total <= 0) {
        continue
      }
      const bucketKey = featuredKeys.has(slice.key) ? slice.key : hasOther ? OTHER_KEY : slice.key
      if (!series.some((item) => item.key === bucketKey)) {
        continue
      }
      const current = buckets.get(bucketKey) ?? { total: 0, durations: [] }
      buckets.set(bucketKey, {
        total: current.total + slice.total,
        durations: [...current.durations, slice],
      })
    }
  }

  const slices: TrendDetailSlice[] = []
  for (const item of series) {
    const bucket = buckets.get(item.key)
    if (bucket === undefined || bucket.total <= 0) {
      continue
    }
    const duration = combineTrendSliceDurations(bucket.durations)
    slices.push({
      key: item.key,
      label: item.label,
      iconKey: item.iconKey,
      color: item.color,
      total: bucket.total,
      durationMs: duration.durationMs,
      durationUnsupported: duration.durationUnsupported,
    })
  }

  const total = slices.length === 0 ? null : slices.reduce((sum, slice) => sum + slice.total, 0)
  return { slices, total }
}

function combineTrendSliceDurations(
  slices: readonly Pick<OverviewTrendSlice, 'durationMs' | 'durationUnsupported'>[],
): { readonly durationMs: number | null; readonly durationUnsupported: boolean } {
  let sum = 0
  let sawKnown = false
  let unsupported = false
  for (const slice of slices) {
    if (slice.durationUnsupported) {
      unsupported = true
    }
    if (slice.durationMs !== null) {
      sum += slice.durationMs
      sawKnown = true
    }
  }
  if (unsupported && !sawKnown) {
    return { durationMs: null, durationUnsupported: true }
  }
  return { durationMs: sawKnown ? sum : null, durationUnsupported: false }
}

function slicesForDimension(point: OverviewTrendPoint, dimension: TrendDimension): readonly OverviewTrendSlice[] {
  return dimension === 'tool' ? point.tools : point.models
}

function compareDesc(left: number, right: number): number {
  return right - left
}

function stackedBarShape(layer: number, colorByKey: ReadonlyMap<string, string>) {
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
    const seriesKey = payload[stackLayerSeriesKey(layer)]
    const roundedTop = topStackLayerIndex(payload) === layer
    const color =
      typeof seriesKey === 'string'
        ? (colorByKey.get(seriesKey) ?? (typeof fill === 'string' ? fill : trendSliceColor(0)))
        : typeof fill === 'string'
          ? fill
          : trendSliceColor(0)
    const displayHeight = Math.max(height, TREND_MIN_SEGMENT_HEIGHT_PX)
    const displayY = y - (displayHeight - height)
    return (
      <Rectangle
        x={x}
        y={displayY}
        width={width}
        height={displayHeight}
        fill={color}
        fillOpacity={typeof fillOpacity === 'number' ? fillOpacity : IN_RANGE_OPACITY}
        stroke="none"
        radius={roundedTop ? [BAR_TOP_RADIUS, BAR_TOP_RADIUS, 0, 0] : [0, 0, 0, 0]}
      />
    )
  }
}

function segmentFillOpacity(
  row: TrendRow,
  seriesKey: string,
  hoveredDay: string | null,
  hoveredSliceKey: string | null,
): number {
  const base = row.inRange ? IN_RANGE_OPACITY : OUT_RANGE_OPACITY
  if (hoveredSliceKey !== null) {
    return seriesKey.length > 0 && seriesKey === hoveredSliceKey ? IN_RANGE_OPACITY : base * DIMMED_OPACITY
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
  // Use unique day keys so cross-year ranges do not collide on month-day labels.
  return { start: first.day, end: last.day }
}


function ratio(part: number | null, whole: number | null): number | null {
  if (part === null || whole === null || whole <= 0) {
    return null
  }
  return part / whole
}

function UsageTrendHoverTooltip({
  row,
  anchor,
}: {
  row: TrendRow
  anchor: TrendColumnHoverAnchor
}): ReactElement {
  return (
    <div className="usage-trend-hover-tooltip ledger-chart-tooltip" style={{ left: anchor.x, top: anchor.y }} role="tooltip">
      <span className="ledger-chart-tooltip-label">{row.label}</span>
      <dl className="usage-trend-tooltip-metrics">
        <div className="usage-trend-tooltip-metric">
          <dt className="usage-trend-tooltip-metric-label">Token 总消耗</dt>
          <dd className="usage-trend-tooltip-metric-value">
            <TokenAmount value={row.total} size="mini" />
          </dd>
        </div>
        <div className="usage-trend-tooltip-metric">
          <dt className="usage-trend-tooltip-metric-label">总耗时</dt>
          <dd className="usage-trend-tooltip-metric-value">
            <DurationAmount value={row.durationMs} unsupported={row.durationUnsupported} size="mini" />
          </dd>
        </div>
      </dl>
    </div>
  )
}
