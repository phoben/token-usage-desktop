import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { BackfillBannerModel } from './backfill-banner'
import { BackfillActivityIcon, MinimizeIcon, ToolGlyph } from './icons'
import { normalizeToolIconKey } from './tool-icon'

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
          <span className="backfill-card-compact-head">
            <span className="backfill-card-title">{shown.title}</span>
            <span className="backfill-card-percent">{shown.overallPercent}</span>
          </span>
          <BackfillTrack ratio={shown.overallRatio} showPercent={false} />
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
        <span className="backfill-card-head-meta">
          <span className="backfill-card-percent">{shown.overallPercent}</span>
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
        </span>
      </div>
      <ul className="backfill-card-rows">
        {shown.rows.map((row) => {
          const icon = normalizeToolIconKey(row.iconKey)
          const percent = formatBackfillPercent(row.ratio)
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

function formatBackfillPercent(ratio: number): string {
  return `${String(Math.round(ratio * 100))}%`
}

function BackfillTrack({ ratio, showPercent = true }: { ratio: number; showPercent?: boolean }): ReactElement {
  const percent = Math.round(ratio * 100)
  const busy = ratio < 1
  const indeterminate = busy && percent === 0
  return (
    <div className="backfill-card-track-wrap">
      <div className={`backfill-card-track${indeterminate ? ' is-pending' : ''}`} aria-hidden="true">
        {indeterminate ? null : (
          <div className={`backfill-card-fill${busy ? ' is-active' : ''}`} style={{ width: `${String(percent)}%` }} />
        )}
      </div>
      {showPercent ? <span className="backfill-card-percent backfill-card-percent-track">{formatBackfillPercent(ratio)}</span> : null}
    </div>
  )
}

function BackfillToolRow({
  icon,
  displayName,
  ratio,
}: {
  icon: string | null
  displayName: string
  ratio: number
}): ReactElement {
  return (
    <>
      <div className="backfill-card-row-head">
        <span className="backfill-card-row-name">
          {icon === null ? null : <ToolGlyph iconKey={icon} size={12} />}
          <span className="truncate">{displayName}</span>
        </span>
        <span className="backfill-card-percent">{formatBackfillPercent(ratio)}</span>
      </div>
      <BackfillTrack ratio={ratio} showPercent={false} />
    </>
  )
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