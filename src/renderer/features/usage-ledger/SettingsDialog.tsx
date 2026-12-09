import { useState, type ReactElement } from 'react'
import { Button, Collapse, Input, Modal, Radio, Switch, Tag } from 'antd'
import type { CollapseProps } from 'antd'
import type { ScanMode } from '@shared/contracts/scan-interval'
import type { ToolSourceStatus, ToolSourceTone } from '@shared/contracts/source-status'
import type { SettingsGroup } from './useLedgerReport'
import { ChevronIcon, ToolGlyph } from './icons'
import { normalizeToolIconKey } from './tool-icon'

const SETTINGS_SECTION_KEYS = ['sources', 'groups', 'behavior', 'privacy'] as const

type SettingsDialogProps = {
  open: boolean
  startupEnabled: boolean
  scanMode: ScanMode
  timeZone: string
  excludedDirectories: readonly string[]
  settingsGroups: readonly SettingsGroup[]
  sourceStatuses: readonly ToolSourceStatus[]
  onClose: () => void
  onToggleStartup: () => void
  onScanMode: (mode: ScanMode) => void
  onAddExcluded: () => void
  onRemoveExcluded: (directory: string) => void
  onCreateGroup: (name: string) => void
  onDeleteGroup: (groupId: string) => void
  appVersion: string
  updateActionLabel: string | null
  updateHint: string | null
  updateBusy: boolean
  onUpdateAction: () => void
}

export function SettingsDialog({
  open,
  startupEnabled,
  scanMode,
  timeZone,
  excludedDirectories,
  settingsGroups,
  sourceStatuses,
  onClose,
  onToggleStartup,
  onScanMode,
  onAddExcluded,
  onRemoveExcluded,
  onCreateGroup,
  onDeleteGroup,
  appVersion,
  updateActionLabel,
  updateHint,
  updateBusy,
  onUpdateAction,
}: SettingsDialogProps): ReactElement {
  const [groupName, setGroupName] = useState('')

  const collapseItems: CollapseProps['items'] = [
    {
      key: 'sources',
      label: <CollapseSectionLabel title="数据来源" note="当前 Windows 用户 · 只读" />,
      children: (
        <>
          {sourceStatuses.length === 0 ? (
            <p className="m-0 border-t border-[var(--line)] px-[19px] py-4 text-xs leading-relaxed text-[var(--muted)]">
              尚未读出数据来源状态；请在本机 Electron 应用中打开设置查看。
            </p>
          ) : (
            sourceStatuses.map((source) => (
              <SourceRow
                key={source.toolId}
                iconKey={normalizeToolIconKey(source.iconKey)}
                name={source.displayName}
                state={source.label}
                detail={source.detail}
                tone={source.tone}
                accountingNote={source.accountingNote}
              />
            ))
          )}
        </>
      ),
    },
    {
      key: 'groups',
      label: <CollapseSectionLabel title="项目分组" />,
      children: (
        <>
        <div className="flex flex-wrap items-end gap-3 border-t border-[var(--line)] px-[19px] py-4">
          <div className="min-w-[200px] flex-1">
            <strong className="mb-1 block text-[13px]">新建分组</strong>
            <p className="m-0 text-xs leading-relaxed text-[var(--muted)]">新发现的仓库会先进入默认分组，可在此创建自定义分组并在侧栏拖入仓库。</p>
          </div>
          <Input
            aria-label="分组名称"
            placeholder="分组名称"
            value={groupName}
            maxLength={40}
            className="max-w-[220px]"
            onChange={(event) => {
              setGroupName(event.target.value)
            }}
            onPressEnter={() => {
              const trimmed = groupName.trim()
              if (trimmed.length === 0) {
                return
              }
              onCreateGroup(trimmed)
              setGroupName('')
            }}
          />
          <Button
            onClick={() => {
              const trimmed = groupName.trim()
              if (trimmed.length === 0) {
                return
              }
              onCreateGroup(trimmed)
              setGroupName('')
            }}
          >
            创建
          </Button>
        </div>
        {settingsGroups.length === 0 ? <p className="m-0 px-[19px] pb-4 text-xs text-[var(--meta)]">当前没有分组。</p> : null}
        <ul className="m-0 list-none px-[19px] pb-4">
          {settingsGroups.map((group) => (
            <li key={group.groupId} className="flex items-center gap-3 border-t border-[var(--line)] py-2 first:border-t-0">
              <span className="min-w-0 flex-1 truncate text-[13px]" title={group.name}>
                {group.name}
              </span>
              {group.builtIn ? <Tag className="m-0 border-0 bg-[var(--surface-warm)] text-[var(--meta)]">内置</Tag> : null}
              {!group.builtIn ? (
                <Button
                  size="small"
                  danger
                  aria-label={`删除分组 ${group.name}`}
                  onClick={() => {
                    onDeleteGroup(group.groupId)
                  }}
                >
                  删除
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        </>
      ),
    },
    {
      key: 'behavior',
      label: <CollapseSectionLabel title="应用行为" />,
      children: (
        <>
        <div className="flex items-center justify-between gap-5 border-t border-[var(--line)] px-[19px] py-4">
          <div>
            <strong className="mb-1 block text-[13px]">开机启动</strong>
            <p className="m-0 text-xs leading-relaxed text-[var(--muted)]">随 Windows 登录启动到托盘，默认关闭。</p>
          </div>
          <Switch aria-label="开机启动" checked={startupEnabled} onChange={onToggleStartup} />
        </div>
        {updateActionLabel !== null ? (
          <div className="flex items-center justify-between gap-5 border-t border-[var(--line)] px-[19px] py-4">
            <div>
              <strong className="mb-1 block text-[13px]">版本与更新</strong>
              <p className="m-0 text-xs leading-relaxed text-[var(--muted)]">
                当前版本 {appVersion}。{updateHint}
              </p>
            </div>
            <Button aria-label={updateActionLabel} loading={updateBusy} onClick={onUpdateAction}>
              {updateActionLabel}
            </Button>
          </div>
        ) : (
          <div className="border-t border-[var(--line)] px-[19px] py-4">
            <strong className="mb-1 block text-[13px]">当前版本</strong>
            <p className="m-0 text-xs leading-relaxed text-[var(--muted)]">{appVersion}。当前构建未启用在线更新。</p>
          </div>
        )}
        <div className="border-t border-[var(--line)] px-[19px] py-4">
          <strong className="mb-1 block text-[13px]">扫描间隔</strong>
          <p className="m-0 text-xs leading-relaxed text-[var(--muted)]">
            实时 60 秒，标准 120 秒，延迟 300 秒。默认标准。只在窗口可见且未最小化时按所选间隔刷新；最小化或只在托盘时不刷新，回到窗口后再刷新一次。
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
        </>
      ),
    },
    {
      key: 'privacy',
      label: <CollapseSectionLabel title="本地数据与隐私" />,
      children: (
        <div className="flex items-center justify-between gap-5 border-t border-[var(--line)] px-[19px] py-4">
          <div>
            <strong className="mb-1 block text-[13px]">离线使用 · 无需登录</strong>
            <p className="m-0 text-xs leading-relaxed text-[var(--muted)]">保存用量、归属和一句会话标题。不保存完整回复或认证信息。</p>
          </div>
          <span className="text-[11px] text-[var(--meta)]">零遥测</span>
        </div>
      ),
    },
  ]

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
      <p className="mb-4 mt-0 text-xs leading-relaxed text-[var(--muted)]">本机来源与运行方式</p>
      <Collapse
        className="settings-collapse"
        bordered={false}
        expandIconPosition="end"
        defaultActiveKey={[...SETTINGS_SECTION_KEYS]}
        expandIcon={({ isActive }) => (
          <ChevronIcon
            className={`h-3.5 w-3.5 shrink-0 text-[var(--muted)] motion-safe:transition-transform motion-safe:duration-200 ${isActive ? 'rotate-90' : ''}`}
          />
        )}
        items={collapseItems}
      />
    </Modal>
  )
}

function CollapseSectionLabel({ title, note }: { title: string; note?: string }): ReactElement {
  return (
    <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
      <h3 className="m-0 text-[13px] font-semibold">{title}</h3>
      {note !== undefined ? <small className="shrink-0 text-[11px] text-[var(--meta)]">{note}</small> : null}
    </div>
  )
}

function SourceRow({
  iconKey,
  name,
  state,
  detail,
  tone,
  accountingNote,
}: {
  iconKey: string | null
  name: string
  state: string
  detail: string
  tone: ToolSourceTone
  accountingNote: string | undefined
}): ReactElement {
  return (
    <div className="grid items-center gap-x-4 gap-y-2 border-t border-[var(--line)] px-[19px] py-4 text-xs max-[760px]:grid-cols-1 min-[761px]:grid-cols-[minmax(180px,1fr)_minmax(120px,0.7fr)_minmax(190px,1.4fr)]">
      <div className="flex items-center gap-2">
        {iconKey !== null ? <ToolGlyph iconKey={iconKey} label={name} size={18} /> : null}
        <strong className="text-[13px]">{name}</strong>
      </div>
      <Tag className={`m-0 w-fit border-0 ${toneClass(tone)}`}>{state}</Tag>
      <span className="leading-relaxed text-[var(--muted)]">{detail}</span>
      {accountingNote !== undefined && accountingNote.trim().length > 0 ? (
        <p className="m-0 text-[11px] leading-relaxed text-[var(--meta)] min-[761px]:col-span-3">
          统计口径：{accountingNote}
        </p>
      ) : null}
    </div>
  )
}

function toneClass(tone: ToolSourceTone): string {
  if (tone === 'good') {
    return 'bg-[color-mix(in_oklch,var(--success)_12%,transparent)] text-[var(--success)]'
  }
  if (tone === 'warn') {
    return 'bg-[color-mix(in_oklch,var(--warn)_12%,transparent)] text-[var(--warn)]'
  }
  return 'bg-[var(--surface-warm)] text-[var(--meta)]'
}