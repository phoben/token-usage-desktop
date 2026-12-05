import type { ReactElement } from 'react'
import type { UpdateAvailable } from '@shared/contracts/update-state'

export function UpdateVersionSummary({ available }: { available: UpdateAvailable }): ReactElement {
  return (
    <div className="text-sm">
      <p className="mb-1 mt-0 font-medium">版本 {available.version}</p>
      {available.date !== null ? <p className="mb-2 mt-0 text-xs text-[var(--meta)]">{available.date}</p> : null}
      {available.notes.trim().length > 0 ? (
        <p className="mb-0 mt-0 whitespace-pre-wrap text-xs leading-relaxed text-[var(--muted)]">{available.notes}</p>
      ) : (
        <p className="mb-0 mt-0 text-xs text-[var(--meta)]">本次更新未附带额外说明。</p>
      )}
    </div>
  )
}