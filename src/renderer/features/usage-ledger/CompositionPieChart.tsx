import { useMemo, type ReactElement } from 'react'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { compositionColor, useLedgerChartTheme } from './chart-theme'
import { buildCompositionSlices } from './composition-chart-data'
import { TokenAmount } from './TokenAmount'
import { SharePercent } from './overview-primitives'
import type { OverviewComposition } from './present-overview'

type CompositionPieChartProps = {
  composition: OverviewComposition
}

export function CompositionPieChart({ composition }: CompositionPieChartProps): ReactElement {
  const theme = useLedgerChartTheme()
  const slices = useMemo(() => buildCompositionSlices(composition), [composition])

  if (slices.length === 0) {
    return <p className="overview-muted">当前范围没有可拆分的 Token 构成</p>
  }

  const primary = [...slices].sort((left, right) => right.share - left.share)[0]

  return (
    <div className="composition-pie ledger-chart">
      <div className="composition-pie-chart">
        <ResponsiveContainer width="100%" height={168}>
          <PieChart>
            <Pie
              data={slices.map((slice) => ({
                ...slice,
                fill: compositionColor(theme, slice.key),
              }))}
              dataKey="value"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius={42}
              outerRadius={64}
              paddingAngle={slices.length > 1 ? 2 : 0}
              cornerRadius={3}
              minAngle={4}
              stroke={theme.surface}
              strokeWidth={2}
              isAnimationActive={false}
            >
              {slices.map((slice) => (
                <Cell key={slice.key} fill={compositionColor(theme, slice.key)} />
              ))}
            </Pie>
            <Tooltip
              content={<PieTooltip />}
              wrapperStyle={{ zIndex: 40, outline: 'none' }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="composition-pie-center" aria-hidden>
          {primary !== undefined ? (
            <>
              <span className="composition-pie-center-value">{Math.round(primary.share * 1000) / 10}%</span>
              <span className="composition-pie-center-label">{primary.label}</span>
            </>
          ) : (
            <span className="overview-share">—</span>
          )}
        </div>
      </div>
      <ul className="composition-pie-legend">
        {slices.map((slice) => (
          <li key={slice.key} className="composition-pie-legend-row">
            <span className="composition-pie-swatch" style={{ backgroundColor: compositionColor(theme, slice.key) }} aria-hidden />
            <span className="composition-pie-label">{slice.label}</span>
            <span className="composition-pie-metric">
              <TokenAmount value={slice.value} size="mini" />
              <SharePercent value={slice.share} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function PieTooltip({
  active,
  payload,
}: {
  active?: boolean
  payload?: readonly { payload?: { label: string; value: number; share: number } }[]
}): ReactElement | null {
  if (active !== true || payload === undefined || payload.length === 0) {
    return null
  }
  const row = payload[0]?.payload
  if (row === undefined) {
    return null
  }
  return (
    <div className="ledger-chart-tooltip composition-pie-tooltip">
      <span className="ledger-chart-tooltip-label">{row.label}</span>
      <span className="ledger-chart-tooltip-value composition-pie-tooltip-metrics">
        <TokenAmount value={row.value} size="mini" />
        <SharePercent value={row.share} />
      </span>
    </div>
  )
}