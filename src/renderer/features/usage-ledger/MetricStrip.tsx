import type { ReactElement, ReactNode } from 'react'
import { DurationAmount } from './DurationAmount'
import { TokenAmount } from './TokenAmount'
import type { UsageTotals } from './types'

type TokenMetricKey = 'input' | 'output' | 'cache'

const tokenMetrics: readonly { key: TokenMetricKey; label: string; foot: string; emphasize: boolean }[] = [
  { key: 'input', label: '输入 Token', foot: '包含缓存读取与写入', emphasize: false },
  { key: 'output', label: '输出 Token', foot: '已确认的输出用量', emphasize: false },
  { key: 'cache', label: '缓存命中', foot: '输入中的缓存读取部分', emphasize: false },
]

export function MetricStrip({ totals }: { totals: UsageTotals | null }): ReactElement {
  return (
    <section
      className="grid grid-cols-5 overflow-hidden rounded-[10px] border border-[var(--line)] bg-[var(--surface)] max-[1200px]:grid-cols-3 max-[900px]:grid-cols-2"
      aria-label="五项用量指标"
    >
      {tokenMetrics.map((metric) => (
        <MetricCell key={metric.key}>
          <div className="mb-3 text-xs text-[var(--muted)]">{metric.label}</div>
          <div className="metric-value-shell min-h-[1.8125rem]">
            <TokenAmount value={totals === null ? null : totals[metric.key]} tone={metric.emphasize ? 'info' : 'default'} size="metric" animate={false} />
          </div>
          <div className="mt-2.5 text-[11px] leading-relaxed text-[var(--meta)]">{metric.foot}</div>
        </MetricCell>
      ))}
      <MetricCell>
        <div className="mb-3 text-xs text-[var(--muted)]">总耗时</div>
        <div className="metric-value-shell min-h-[1.8125rem]">
          <DurationAmount
            value={totals === null ? null : totals.durationMs}
            unsupported={totals?.durationUnsupported === true}
            size="metric"
          />
        </div>
        <div className="mt-2.5 text-[11px] leading-relaxed text-[var(--meta)]">回合 Agent 运行时间</div>
      </MetricCell>
      <MetricCell>
        <div className="mb-3 text-xs text-[var(--muted)]">总量 Token</div>
        <div className="metric-value-shell min-h-[1.8125rem]">
          <TokenAmount value={totals === null ? null : totals.total} tone="info" size="metric" animate={false} />
        </div>
        <div className="mt-2.5 text-[11px] leading-relaxed text-[var(--meta)]">输入 + 输出 · 不叠加缓存</div>
      </MetricCell>
    </section>
  )
}

function MetricCell({ children }: { children: ReactNode }): ReactElement {
  return (
    <div className="metric-cell min-w-0 border-[var(--line)] border-r px-5 py-5 last:border-r-0 max-[1200px]:border-b max-[1200px]:nth-[3n]:border-r-0 max-[1200px]:last:border-b-0 max-[900px]:even:border-r-0">
      {children}
    </div>
  )
}