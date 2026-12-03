import type { ReactElement } from 'react'
import { Modal, Switch, Tag } from 'antd'
import { ToolGlyph } from './icons'

type SettingsDialogProps = {
  open: boolean
  startupEnabled: boolean
  onClose: () => void
  onToggleStartup: () => void
}

export function SettingsDialog({ open, startupEnabled, onClose, onToggleStartup }: SettingsDialogProps): ReactElement {
  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={720}
      destroyOnHidden
      title="设置"
      styles={{ body: { maxHeight: 'calc(100vh - 180px)', overflow: 'auto' }, mask: { backgroundColor: 'rgba(0, 0, 0, 0.58)' } }}
    >
      <p className="-mt-2 mb-4 text-xs text-[var(--muted)]">本机来源与运行方式 · 演示状态</p>
      <section className="overflow-hidden rounded-[10px] border border-[var(--line)]">
        <SectionHead title="数据来源" note="当前 Windows 用户 · 只读" />
        <SourceRow icon="codex" name="Codex" state="今日已检查" good detail="可读来源已扫描" />
        <SourceRow icon="claude" name="Claude Code" state="历史回填中" detail="今天可查询，较早记录仍可能补入" />
        <p className="m-0 px-[19px] py-3 text-xs leading-relaxed text-[var(--muted)]">来源不可读时说明影响范围，不将缺失解释为零用量。</p>
      </section>
      <section className="mt-3.5 overflow-hidden rounded-[10px] border border-[var(--line)]">
        <SectionHead title="应用行为" />
        <div className="flex items-center justify-between gap-5 border-t border-[var(--line)] px-[19px] py-4">
          <div>
            <strong className="mb-1 block text-[13px]">开机启动</strong>
            <p className="m-0 text-xs leading-relaxed text-[var(--muted)]">随 Windows 登录启动到托盘，默认关闭。</p>
          </div>
          <Switch aria-label="开机启动" checked={startupEnabled} onChange={onToggleStartup} />
        </div>
        <div className="flex items-center justify-between gap-5 border-t border-[var(--line)] px-[19px] py-4">
          <div>
            <strong className="mb-1 block text-[13px]">关闭窗口后驻留托盘</strong>
            <p className="m-0 text-xs leading-relaxed text-[var(--muted)]">关窗继续采集与日结；退出后停止。</p>
          </div>
          <Tag className="m-0 border-0 bg-[color-mix(in_oklch,var(--success)_12%,transparent)] text-[var(--success)]">已启用</Tag>
        </div>
        <div className="flex items-center justify-between gap-5 border-t border-[var(--line)] px-[19px] py-4">
          <div>
            <strong className="mb-1 block text-[13px]">统计时区</strong>
            <p className="m-0 text-xs leading-relaxed text-[var(--muted)]">按 Windows 当前时区划分自然日。</p>
          </div>
          <span className="text-[11px] text-[var(--meta)]">{formatTimeZoneOffset(new Date())}</span>
        </div>
      </section>
      <section className="mt-3.5 overflow-hidden rounded-[10px] border border-[var(--line)]">
        <SectionHead title="本地数据与隐私" />
        <div className="flex items-center justify-between gap-5 border-t border-[var(--line)] px-[19px] py-4">
          <div>
            <strong className="mb-1 block text-[13px]">离线使用 · 无需登录</strong>
            <p className="m-0 text-xs leading-relaxed text-[var(--muted)]">只保存统计必需信息，不保存会话正文、标题或认证信息。</p>
          </div>
          <span className="text-[11px] text-[var(--meta)]">零遥测</span>
        </div>
      </section>
    </Modal>
  )
}

function SectionHead({ title, note }: { title: string; note?: string }): ReactElement {
  return (
    <div className="flex items-center justify-between gap-3 px-[19px] py-3.5">
      <h3 className="m-0 text-[13px] font-semibold">{title}</h3>
      {note !== undefined ? <small className="text-[11px] text-[var(--meta)]">{note}</small> : null}
    </div>
  )
}

function SourceRow({ icon, name, state, detail, good = false }: { icon: 'codex' | 'claude'; name: string; state: string; detail: string; good?: boolean }): ReactElement {
  return (
    <div className="grid items-center gap-4 border-t border-[var(--line)] px-[19px] py-4 text-xs max-[760px]:grid-cols-1 min-[761px]:grid-cols-[minmax(180px,1fr)_minmax(120px,0.7fr)_minmax(190px,1.4fr)]">
      <div className="flex items-center gap-2">
        <ToolGlyph name={icon} size={18} />
        <strong className="text-[13px]">{name}</strong>
      </div>
      <Tag className={`m-0 w-fit border-0 ${good ? 'bg-[color-mix(in_oklch,var(--success)_12%,transparent)] text-[var(--success)]' : 'bg-[color-mix(in_oklch,var(--warn)_12%,transparent)] text-[var(--warn)]'}`}>{state}</Tag>
      <span className="leading-relaxed text-[var(--muted)]">{detail}</span>
    </div>
  )
}

function formatTimeZoneOffset(date: Date): string {
  const minutes = -date.getTimezoneOffset()
  const sign = minutes >= 0 ? '+' : '-'
  const absolute = Math.abs(minutes)
  const hours = String(Math.floor(absolute / 60)).padStart(2, '0')
  const rest = String(absolute % 60).padStart(2, '0')
  return `UTC${sign}${hours}:${rest}`
}
