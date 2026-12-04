import type { ReactElement } from 'react'
import type { ScanActivity } from '@shared/contracts/scan-activity'

export function StatusBar({ detail, activity }: { detail: string; activity: ScanActivity }): ReactElement {
  const busy = activity === 'scanning' || activity === 'writing' || detail === '正在读取本地账本'
  const label =
    activity === 'scanning' ? '正在扫描' : activity === 'writing' ? '正在写入' : detail === '未连接主进程账本' || detail === '账本查询没有完成' ? detail : '已是最新'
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
