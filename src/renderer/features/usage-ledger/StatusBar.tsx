import type { ReactElement } from 'react'
import type { LedgerStatus } from '@shared/contracts/ledger-status'

export function StatusBar({ status, error }: { status: LedgerStatus; error: string | null }): ReactElement {
  const label = error ?? status.label
  const busy = error !== null || status.busy
  return (
    <footer className="flex h-[29px] shrink-0 items-center justify-between gap-4 overflow-hidden border-t border-[var(--border)] bg-[var(--surface)] px-4 font-mono text-[10px] whitespace-nowrap text-[var(--meta)]">
      <div className="flex items-center gap-2">
        <span className={`h-1.5 w-1.5 rounded-full bg-[var(--success)] ${busy ? 'animate-pulse' : ''}`} />
        <span>本机账本就绪 · 如遇问题请联系超哥进行反馈</span>
      </div>
      <div>{label}</div>
    </footer>
  )
}