import { useCallback, type MouseEvent, type ReactElement } from 'react'
import { Layer, Rectangle, usePlotArea, ZIndexLayer } from 'recharts'
import { buildTrendColumnHitZones } from './trend-column-hit-zones'

type TrendColumnHitRow = {
  readonly day: string
}

export type TrendColumnHoverAnchor = {
  readonly x: number
  readonly y: number
}

type TrendColumnHitLayerProps = {
  readonly rows: readonly TrendColumnHitRow[]
  readonly onHoverDay: (day: string, anchor: TrendColumnHoverAnchor) => void
  readonly onHoverEnd: () => void
}

export function TrendColumnHitLayer({ rows, onHoverDay, onHoverEnd }: TrendColumnHitLayerProps): ReactElement | null {
  const plotArea = usePlotArea()
  const handleHover = useCallback(
    (day: string, event: Pick<MouseEvent, 'clientX' | 'clientY'> & { currentTarget: SVGElement }) => {
      const host = event.currentTarget.ownerSVGElement?.closest('.usage-trend-chart')
      if (!(host instanceof HTMLElement)) {
        onHoverDay(day, { x: 0, y: 0 })
        return
      }
      const rect = host.getBoundingClientRect()
      onHoverDay(day, { x: event.clientX - rect.left, y: event.clientY - rect.top })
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
              onMouseEnter={(event) => {
                handleHover(row.day, event)
              }}
              onMouseMove={(event) => {
                handleHover(row.day, event)
              }}
              onMouseLeave={onHoverEnd}
            />
          )
        })}
      </Layer>
    </ZIndexLayer>
  )
}