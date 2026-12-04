import { useCallback, type ReactElement } from 'react'
import { Layer, Rectangle, usePlotArea, useXAxisTicks, ZIndexLayer } from 'recharts'

type TrendColumnHitRow = {
  readonly day: string
  readonly label: string
}

type TrendColumnHitLayerProps = {
  readonly rows: readonly TrendColumnHitRow[]
  readonly onHoverDay: (day: string) => void
}

export function TrendColumnHitLayer({ rows, onHoverDay }: TrendColumnHitLayerProps): ReactElement | null {
  const plotArea = usePlotArea()
  const ticks = useXAxisTicks()
  const handleHover = useCallback(
    (day: string) => {
      onHoverDay(day)
    },
    [onHoverDay],
  )

  if (plotArea === undefined || ticks === undefined || rows.length === 0) {
    return null
  }

  return (
    <ZIndexLayer zIndex={1300}>
      <Layer className="usage-trend-hit-layer">
        {rows.map((row, index) => {
          const tick = findTickForRow(ticks, row, index)
          if (tick === undefined) {
            return null
          }
          const halfBand = tickHalfWidth(tick, ticks)
          const x = tick.coordinate - halfBand
          const width = halfBand * 2
          return (
            <Rectangle
              key={row.day}
              x={x}
              y={plotArea.y}
              width={width}
              height={plotArea.height}
              fill="transparent"
              stroke="none"
              onMouseEnter={() => {
                handleHover(row.day)
              }}
            />
          )
        })}
      </Layer>
    </ZIndexLayer>
  )
}

type AxisTick = {
  readonly value: unknown
  readonly coordinate: number
  readonly index: number
  readonly offset?: number
}

function findTickForRow(ticks: readonly AxisTick[], row: TrendColumnHitRow, rowIndex: number): AxisTick | undefined {
  const byIndex = ticks[rowIndex]
  if (byIndex !== undefined && tickLabel(byIndex) === row.label) {
    return byIndex
  }
  return ticks.find((tick) => tickLabel(tick) === row.label)
}

function tickLabel(tick: AxisTick): string {
  return String(tick.value)
}

function tickHalfWidth(tick: AxisTick, ticks: readonly AxisTick[]): number {
  if (tick.offset !== undefined && tick.offset > 0) {
    return tick.offset
  }
  const next = ticks[tick.index + 1]
  if (next !== undefined) {
    return Math.abs(next.coordinate - tick.coordinate) / 2
  }
  const previous = ticks[tick.index - 1]
  if (previous !== undefined) {
    return Math.abs(tick.coordinate - previous.coordinate) / 2
  }
  return 12
}