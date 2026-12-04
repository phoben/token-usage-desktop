import type { ReactElement, ReactNode } from 'react'

export function WindowChrome({ children }: { children: ReactNode }): ReactElement {
  return (
    <div className="window-chrome">
      <div className="window-surface">{children}</div>
    </div>
  )
}
