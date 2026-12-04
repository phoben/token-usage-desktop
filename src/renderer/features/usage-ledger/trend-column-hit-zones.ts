export type TrendPlotArea = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export type TrendColumnHitZone = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** One equal category band per row; matches Recharts categorical layout independent of visible axis ticks. */
export function buildTrendColumnHitZones(plotArea: TrendPlotArea, rowCount: number): readonly TrendColumnHitZone[] {
  if (rowCount <= 0 || plotArea.width <= 0 || plotArea.height <= 0) {
    return []
  }
  const bandWidth = plotArea.width / rowCount
  return Array.from({ length: rowCount }, (_, index) => ({
    x: plotArea.x + index * bandWidth,
    y: plotArea.y,
    width: bandWidth,
    height: plotArea.height,
  }))
}