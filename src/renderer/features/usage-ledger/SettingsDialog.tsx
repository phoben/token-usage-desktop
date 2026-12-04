import type { ReactElement } from 'react'
import { Button, Modal, Radio, Switch, Tag } from 'antd'
import type { ScanMode } from '@shared/contracts/scan-interval'
import { ToolGlyph } from './icons'

type SettingsDialogProps = {
  open: boolean
  startupEnabled: boolean
  scanMode: ScanMode
  timeZone: string
  excludedDirectories: readonly string[]
  onClose: () => void
  onToggleStartup: () => void
  onScanMode: (mode: ScanMode) => void
  onAddExcluded: () => void
  onRemoveExcluded: (directory: string) => void
}

export function SettingsDialog({
  open,
  startupEnabled,
  scanMode,
  timeZone,
  excludedDirectories,
  onClose,
  onToggleStartup,
  onScanMode,
  onAddExcluded,
  onRemoveExcluded,
}: SettingsDialogProps): ReactElement {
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
        <div className="border-t border-[var(--line)] px-[19px] py-4">
          <strong className="mb-1 block text-[13px]">扫描间隔</strong>
          <p className="m-0 text-xs leading-relaxed text-[var(--muted)]">
            实时 10 秒，标准 60 秒，延迟 300 秒。默认标准。窗口在托盘里仍按此间隔采集，回到窗口后再查询。
          </p>
          <Radio.Group
            className="mt-3"
            aria-label="扫描间隔"
            value={scanMode}
            onChange={(event) => {
              const value: unknown = event.target.value
              if (value === 'live' || value === 'standard' || value === 'delayed') {
                onScanMode(value)
              }
            }}
          >
            <Radio value="live">实时</Radio>
            <Radio value="standard">标准</Radio>
            <Radio value="delayed">延迟</Radio>
          </Radio.Group>
        </div>
        <div className="border-t border-[var(--line)] px-[19px] py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <strong className="mb-1 block text-[13px]">排除工作区</strong>
              <p className="m-0 text-xs leading-relaxed text-[var(--muted)]">
                选中的本地目录及其子目录不再采集，也不会出现在项目或待归属中。取消排除后，已经入账的用量会重新显示。
              </p>
            </div>
            <Button onClick={onAddExcluded}>添加目录</Button>
          </div>
          {excludedDirectories.length === 0 ? <p className="mt-3 mb-0 text-xs text-[var(--meta)]">当前没有排除目录。</p> : null}
          <ul className="m-0 mt-3 list-none p-0">
            {excludedDirectories.map((directory) => (
              <li key={directory} className="flex items-center gap-3 border-t border-[var(--line)] py-2 first:border-t-0">
                <span className="min-w-0 flex-1 truncate font-mono text-[11px]" title={directory}>
                  {directory}
                </span>
                <Button
                  size="small"
                  aria-label={`移除排除目录 ${directory}`}
                  onClick={() => {
                    onRemoveExcluded(directory)
                  }}
                >
                  移除
                </Button>
              </li>
            ))}
          </ul>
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
            <p className="m-0 text-xs leading-relaxed text-[var(--muted)]">当前统计时区是 {timeZone}，自然日按此时区划分。</p>
          </div>
          <span className="text-[11px] text-[var(--meta)]">{timeZone}</span>
        </div>
      </section>
      <section className="mt-3.5 overflow-hidden rounded-[10px] border border-[var(--line)]">
        <SectionHead title="本地数据与隐私" />
        <div className="flex items-center justify-between gap-5 border-t border-[var(--line)] px-[19px] py-4">
          <div>
            <strong className="mb-1 block text-[13px]">离线使用 · 无需登录</strong>
            <p className="m-0 text-xs leading-relaxed text-[var(--muted)]">保存用量、归属和一句会话标题。不保存完整回复或认证信息。</p>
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
