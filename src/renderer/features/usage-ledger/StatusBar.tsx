import type { ReactElement } from 'react'

export function StatusBar(): ReactElement {
  return (
    <footer className="flex h-[29px] shrink-0 items-center justify-between gap-4 overflow-hidden border-t border-[var(--border)] bg-[var(--surface)] px-4 font-mono text-[10px] whitespace-nowrap text-[var(--meta)]">
      <div className="flex items-center gap-2">
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
        <span>本机账本就绪 · 只读来源</span>
      </div>
      <div>原型数据 · 未连接真实日志</div>
    </footer>
  )
}
