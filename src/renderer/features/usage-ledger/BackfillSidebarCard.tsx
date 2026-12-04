import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { BackfillBannerModel } from './backfill-banner'
import { BackfillActivityIcon, MinimizeIcon, ToolGlyph } from './icons'
import type { ToolIconName } from './types'

const compactStorageKey = 'ledger-backfill-card-compact'

export function BackfillSidebarCard({ model }: { model: BackfillBannerModel | null }): ReactElement | null {
  const last = useRef<BackfillBannerModel | null>(null)
  const lastWaveId = useRef<string | null>(null)
  const [phase, setPhase] = useState<'open' | 'leave' | 'closed'>(model === null ? 'closed' : 'open')
  const [compact, setCompact] = useState(() => readCompactPreference())

  useEffect(() => {
    if (model !== null) {
      last.current = model
      if (lastWaveId.current !== model.waveId) {
        lastWaveId.current = model.waveId
        setCompact(false)
        writeCompactPreference(false)
      }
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

  const ariaSummary = `${shown.title} ${shown.overallPercent}`

  if (compact) {
    return (
      <button
        type="button"
        className={`backfill-card backfill-card-compact${phase === 'leave' ? ' is-leaving' : ''}`}
        aria-label={ariaSummary}
        aria-expanded={false}
        onClick={() => {
          setCompact(false)
          writeCompactPreference(false)
        }}
      >
        <BackfillActivityIcon className="backfill-card-activity h-4 w-4 shrink-0" />
        <span className="backfill-card-compact-body">
          <span className="backfill-card-title">{shown.title}</span>
          <BackfillTrack ratio={shown.overallRatio} />
        </span>
      </button>
    )
  }

  return (
    <section
      className={`backfill-card-expanded${phase === 'leave' ? ' is-leaving' : ''}`}
      aria-label={ariaSummary}
    >
      <div className="backfill-card-head">
        <span className="backfill-card-title">{shown.title}</span>
        <button
          type="button"
          className="backfill-card-minimize ledger-no-drag"
          aria-label="最小化回填进度"
          onClick={() => {
            setCompact(true)
            writeCompactPreference(true)
          }}
        >
          <MinimizeIcon className="h-3.5 w-3.5" />
        </button>
      </div>
      <ul className="backfill-card-rows">
        {shown.rows.map((row) => {
          const icon = toolIcon(row.iconKey)
          const percent = `${String(Math.round(row.ratio * 100))}%`
          return (
            <li key={row.toolId} aria-label={`${row.displayName} ${percent}`}>
              <BackfillToolRow icon={icon} displayName={row.displayName} ratio={row.ratio} />
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function BackfillTrack({ ratio }: { ratio: number }): ReactElement {
  return (
    <div className="backfill-card-track" aria-hidden="true">
      <div className="backfill-card-fill" style={{ width: `${String(Math.round(ratio * 100))}%` }} />
    </div>
  )
}

function BackfillToolRow({
  icon,
  displayName,
  ratio,
}: {
  icon: ToolIconName | null
  displayName: string
  ratio: number
}): ReactElement {
  return (
    <>
      <div className="backfill-card-row-head">
        <span className="backfill-card-row-name">
          {icon === null ? null : <ToolGlyph name={icon} size={12} />}
          <span className="truncate">{displayName}</span>
        </span>
      </div>
      <BackfillTrack ratio={ratio} />
    </>
  )
}

function toolIcon(iconKey: string): ToolIconName | null {
  if (iconKey === 'codex' || iconKey === 'claude' || iconKey === 'grok' || iconKey === 'cursor') {
    return iconKey
  }
  return null
}

function readCompactPreference(): boolean {
  try {
    return localStorage.getItem(compactStorageKey) === '1'
  } catch {
    return false
  }
}

function writeCompactPreference(compact: boolean): void {
  try {
    if (compact) {
      localStorage.setItem(compactStorageKey, '1')
      return
    }
    localStorage.removeItem(compactStorageKey)
  } catch {
    // ignore
  }
}