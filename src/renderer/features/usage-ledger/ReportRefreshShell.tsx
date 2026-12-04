import type { ReactElement, ReactNode } from 'react'

type ReportRefreshShellProps = {
  pending: boolean
  children: ReactNode
}

export function ReportRefreshShell({ pending, children }: ReportRefreshShellProps): ReactElement {
  return (
    <div className={`ledger-report-shell${pending ? ' is-pending' : ''}`} aria-busy={pending}>
      {pending ? (
        <>
          <div className="ledger-report-progress" aria-hidden />
          <span className="ledger-a11y-busy">正在更新用量</span>
        </>
      ) : null}
      <div className="ledger-report-body">{children}</div>
    </div>
  )
}