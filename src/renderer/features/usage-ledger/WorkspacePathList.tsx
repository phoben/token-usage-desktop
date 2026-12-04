import { useState, type ReactElement } from 'react'
import type { WorkspacePathItem } from './report-header'

export function WorkspacePathList({ paths }: { paths: readonly WorkspacePathItem[] }): ReactElement | null {
  const [open, setOpen] = useState(false)
  const excludedCount = paths.filter((item) => item.excluded).length
  if (paths.length === 0) {
    return null
  }
  return (
    <section className="mt-8 rounded-xl border border-[var(--line)] bg-[var(--surface)]">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left"
        aria-expanded={open}
        onClick={() => {
          setOpen((current) => !current)
        }}
      >
        <span className="text-[13px] text-[var(--fg)]">工作区路径</span>
        <span className="text-[12px] text-[var(--muted)] tabular-nums">
          {paths.length} 个{excludedCount > 0 ? ` · 已排除 ${String(excludedCount)} 个` : ''} · {open ? '收起' : '展开'}
        </span>
      </button>
      {open ? (
        <ul className="m-0 flex list-none flex-col gap-2 px-3 pb-3">
          {paths.map((item) => (
            <li
              key={item.path}
              className="flex items-start justify-between gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface-warm)] px-3 py-2 font-mono text-[12px] leading-5 text-[var(--fg-2)]"
            >
              <span className="min-w-0 break-all">{item.path}</span>
              {item.excluded ? <span className="shrink-0 text-[11px] text-[var(--muted)]">已排除</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
