import type { ReactElement } from 'react'
import type { UpdateAvailable } from '@shared/contracts/update-state'
import { formatUpdateReleaseDate } from './update-version-summary'

export function UpdateVersionSummary({ available }: { available: UpdateAvailable }): ReactElement {
  const releaseDate = formatUpdateReleaseDate(available.date)
  const notes = available.notes.trim()

  return (
    <div className="text-sm">
      <p className="mb-1 mt-0 font-medium">版本 {available.version}</p>
      {releaseDate !== null ? <p className="mb-2 mt-0 text-xs text-[var(--meta)]">{releaseDate}</p> : null}
      <p className="mb-1 mt-0 text-[11px] font-semibold tracking-[-0.01em] text-[var(--meta)]">更新说明</p>
      {notes.length > 0 ? (
        <p className="mb-0 mt-0 whitespace-pre-wrap text-xs leading-relaxed text-[var(--muted)]">{notes}</p>
      ) : (
        <p className="mb-0 mt-0 text-xs text-[var(--meta)]">本次更新未附带额外说明。</p>
      )}
    </div>
  )
}