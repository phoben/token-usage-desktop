import { Button } from 'antd'
import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { BackfillBannerModel } from './backfill-banner'
import { ToolGlyph } from './icons'
import type { ToolIconName } from './types'

export function BackfillBanner({
  model,
  onDismiss,
}: {
  model: BackfillBannerModel | null
  onDismiss: () => void
}): ReactElement | null {
  const last = useRef<BackfillBannerModel | null>(null)
  const [phase, setPhase] = useState<'open' | 'leave' | 'closed'>(model === null ? 'closed' : 'open')

  useEffect(() => {
    if (model !== null) {
      last.current = model
      setPhase('open')
      return
    }
    if (last.current === null) {
      setPhase('closed')
      return
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      last.current = null
      setPhase('closed')
      return
    }
    setPhase('leave')
    const timer = window.setTimeout(() => {
      last.current = null
      setPhase('closed')
    }, 200)
    return () => {
      window.clearTimeout(timer)
    }
  }, [model])

  const shown = model ?? (phase === 'closed' ? null : last.current)
  if (shown === null) {
    return null
  }

  return (
    <section
      className={`backfill-banner mt-4 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-4 py-3${phase === 'leave' ? ' is-leaving' : ''}`}
      aria-label="回填进度"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="m-0 text-[13px] font-medium text-[var(--fg)]">{shown.title}</h2>
          <p className="m-0 mt-1 text-[12px] leading-relaxed text-[var(--muted)]">{shown.detail}</p>
        </div>
        <Button type="text" className="ledger-no-drag shrink-0" onClick={onDismiss}>
          收起
        </Button>
      </div>
      <ul className="m-0 mt-3 flex list-none flex-col gap-2.5 p-0">
        {shown.rows.map((row) => {
          const icon = toolIcon(row.iconKey)
          return (
            <li key={row.toolId}>
              <div className="mb-1 flex items-center justify-between gap-3 text-[12px]">
                <span className="flex min-w-0 items-center gap-2 text-[var(--fg-2)]">
                  {icon === null ? null : <ToolGlyph name={icon} size={14} />}
                  <span className="truncate">{row.displayName}</span>
                </span>
                <span className="shrink-0 font-mono text-[11px] text-[var(--meta)]">{row.label}</span>
              </div>
              <div className="h-1 overflow-hidden rounded-full bg-[var(--line)]" aria-hidden="true">
                <div className="h-full bg-[var(--info)]" style={{ width: `${String(Math.round(row.ratio * 100))}%` }} />
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function toolIcon(iconKey: string): ToolIconName | null {
  if (iconKey === 'codex' || iconKey === 'claude' || iconKey === 'grok' || iconKey === 'cursor') {
    return iconKey
  }
  return null
}
