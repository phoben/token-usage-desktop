import { useCallback, type ReactElement } from 'react'
import { Layer, Rectangle, usePlotArea, ZIndexLayer } from 'recharts'
import { buildTrendColumnHitZones } from './trend-column-hit-zones'

type TrendColumnHitRow = {
  readonly day: string
}

type TrendColumnHitLayerProps = {
  readonly rows: readonly TrendColumnHitRow[]
  readonly onHoverDay: (day: string) => void
}

export function TrendColumnHitLayer({ rows, onHoverDay }: TrendColumnHitLayerProps): ReactElement | null {
  const plotArea = usePlotArea()
  const handleHover = useCallback(
    (day: string) => {
      onHoverDay(day)
    },
    [onHoverDay],
  )

  if (plotArea === undefined || rows.length === 0) {
    return null
  }

  const zones = buildTrendColumnHitZones(plotArea, rows.length)

  return (
    <ZIndexLayer zIndex={1300}>
      <Layer className="usage-trend-hit-layer">
        {rows.map((row, index) => {
          const zone = zones[index]
          if (zone === undefined) {
            return null
          }
          return (
            <Rectangle
              key={row.day}
              x={zone.x}
              y={zone.y}
              width={zone.width}
              height={zone.height}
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