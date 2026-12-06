import type { ReactElement } from 'react'
import { useId } from 'react'
import type { UpdateSnapshot } from '@shared/contracts/update-state'
import { updateIsBusy, updateProgressPercent } from './update-settings'

type UpdateTitlebarButtonProps = {
  snapshot: UpdateSnapshot
  visible: boolean
  onClick: () => void
}

const RING_RADIUS = 8
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

export function UpdateTitlebarButton({ snapshot, visible, onClick }: UpdateTitlebarButtonProps): ReactElement | null {
  if (!visible || !snapshot.enabled) {
    return null
  }

  const busy = updateIsBusy(snapshot.status)
  const downloading = snapshot.status === 'downloading'
  const installing = snapshot.status === 'installing' || snapshot.status === 'restarting'
  const progress = updateProgressPercent(snapshot.progress.downloadedBytes, snapshot.progress.contentLength)
  const showRing = downloading || installing
  const ariaLabel = busy
    ? installing
      ? '正在安装更新'
      : progress === null
        ? '正在下载更新'
        : `正在下载更新 ${progress}%`
    : '下载更新'

  return (
    <button
      type="button"
      className={`update-titlebar-btn grid h-11 w-11 place-items-center rounded-md${busy ? ' update-titlebar-btn--busy' : ''}`}
      aria-label={ariaLabel}
      title={ariaLabel}
      disabled={busy}
      onClick={onClick}
      onDoubleClick={(event) => {
        event.stopPropagation()
      }}
    >
      {showRing ? (
        <UpdateProgressRing progress={installing ? 100 : progress} indeterminate={downloading && progress === null} />
      ) : (
        <UpdateIdleIcon />
      )}
    </button>
  )
}

function UpdateIdleIcon(): ReactElement {
  const gradientId = useId()
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-[18px] w-[18px]">
      <defs>
        <linearGradient id={gradientId} x1="5" y1="5" x2="19" y2="19" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="55%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#c026d3" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="9" fill={`url(#${gradientId})`} />
      <path
        d="M12 8.25v5.25m-2.65-2.25L12 13.5l2.65-2.25M8.25 16.25h7.5"
        stroke="#fff"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function UpdateProgressRing({ progress, indeterminate }: { progress: number | null; indeterminate: boolean }): ReactElement {
  const gradientId = useId()
  const clamped = progress === null ? null : Math.min(100, Math.max(0, progress))
  const dashOffset = clamped === null ? RING_CIRCUMFERENCE * 0.72 : RING_CIRCUMFERENCE * (1 - clamped / 100)

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`h-[18px] w-[18px]${indeterminate ? ' update-titlebar-ring--indeterminate' : ''}`}
    >
      <defs>
        <linearGradient id={gradientId} x1="4" y1="4" x2="20" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="55%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#c026d3" />
        </linearGradient>
      </defs>
      <circle
        cx="12"
        cy="12"
        r={RING_RADIUS}
        stroke="color-mix(in oklch, #6366f1 22%, var(--chrome-line))"
        strokeWidth="2.25"
        fill="none"
      />
      <circle
        cx="12"
        cy="12"
        r={RING_RADIUS}
        stroke={`url(#${gradientId})`}
        strokeWidth="2.25"
        fill="none"
        strokeLinecap="round"
        strokeDasharray={RING_CIRCUMFERENCE}
        strokeDashoffset={dashOffset}
        transform="rotate(-90 12 12)"
      />
    </svg>
  )
}