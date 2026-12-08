import { Component, type ErrorInfo, type ReactElement, type ReactNode } from 'react'

type ErrorBoundaryProps = {
  children: ReactNode
}

type ErrorBoundaryState = {
  failed: boolean
  detail: string | null
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { failed: false, detail: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { failed: true, detail: error instanceof Error ? error.message : String(error) }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('renderer crashed', error, info.componentStack)
  }

  private recover = (): void => {
    this.setState({ failed: false, detail: null })
  }

  private reload = (): void => {
    window.location.reload()
  }

  override render(): ReactElement {
    if (!this.state.failed) {
      return <>{this.props.children}</>
    }
    return (
      <div className="flex h-full min-h-[100vh] flex-col items-center justify-center gap-4 bg-[var(--chrome,#07080a)] px-6 text-center text-[var(--fg,#f4f4f5)]">
        <p className="m-0 text-base font-semibold tracking-[-0.02em]">界面刚才中断了</p>
        <p className="m-0 max-w-[28rem] text-sm leading-6 text-[var(--muted,#a1a1aa)]">可以重试恢复当前页；若仍异常，请关闭窗口后再从托盘打开。</p>
        {this.state.detail !== null ? (
          <p className="m-0 max-w-[36rem] break-words font-mono text-xs leading-5 text-[var(--danger,#f87171)]">{this.state.detail}</p>
        ) : null}
        <div className="flex items-center gap-3">
          <button type="button" className="rounded-md border border-[var(--line,#3f3f46)] bg-transparent px-3.5 py-1.5 text-sm" onClick={this.recover}>
            重试
          </button>
          <button type="button" className="rounded-md bg-[var(--info,#57c1ff)] px-3.5 py-1.5 text-sm font-medium text-[#071018]" onClick={this.reload}>
            重新加载
          </button>
        </div>
      </div>
    )
  }
}
