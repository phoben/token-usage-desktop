import { CSSTransition, SwitchTransition } from 'react-transition-group'
import { useRef, type ReactElement, type ReactNode } from 'react'

type LedgerViewTransitionProps = {
  viewKey: string
  children: ReactNode
}

export function LedgerViewTransition({ viewKey, children }: LedgerViewTransitionProps): ReactElement {
  const nodeRef = useRef<HTMLDivElement>(null)

  return (
    <SwitchTransition mode="out-in">
      <CSSTransition key={viewKey} nodeRef={nodeRef} timeout={{ enter: 320, exit: 220 }} classNames="ledger-view" unmountOnExit>
        <div ref={nodeRef} className="ledger-view-pane">
          {children}
        </div>
      </CSSTransition>
    </SwitchTransition>
  )
}