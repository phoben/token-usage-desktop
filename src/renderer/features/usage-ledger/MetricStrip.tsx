import type { ReactElement } from 'react'
import { TokenAmount } from './TokenAmount'
import type { UsageTotals } from './types'

const metrics: readonly { key: keyof UsageTotals; label: string; foot: string; emphasize: boolean }[] = [
  { key: 'input', label: '输入 Token', foot: '包含缓存读取与写入', emphasize: false },
  { key: 'output', label: '输出 Token', foot: '已确认的输出用量', emphasize: false },
  { key: 'cache', label: '缓存命中', foot: '输入中的缓存读取部分', emphasize: false },
  { key: 'total', label: '总量 Token', foot: '输入 + 输出 · 不叠加缓存', emphasize: true },
]

export function MetricStrip({ totals }: { totals: UsageTotals | null }): ReactElement {
  return (
    <section className="grid grid-cols-4 overflow-hidden rounded-[10px] border border-[var(--line)] bg-[var(--surface)] max-[1050px]:grid-cols-2" aria-label="四项用量指标">
      {metrics.map((metric, index) => (
        <div
          key={metric.key}
          className={`min-w-0 border-[var(--line)] px-5 py-5 max-[1050px]:border-b max-[1050px]:nth-[n+3]:border-b-0 ${index < 3 ? 'border-r' : ''} max-[1050px]:nth-[2n]:border-r-0`}
        >
          <div className="mb-3 text-xs text-[var(--muted)]">{metric.label}</div>
          <div>
            <TokenAmount value={totals === null ? null : totals[metric.key]} tone={metric.emphasize ? 'info' : 'default'} size="metric" />
          </div>
          <div className="mt-2.5 text-[11px] leading-relaxed text-[var(--meta)]">{metric.foot}</div>
        </div>
      ))}
    </section>
  )
}
