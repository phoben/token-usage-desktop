import type { ReactElement } from 'react'
import { Button, Checkbox, Modal, Select } from 'antd'
import { assignableProjects } from './sample-data'
import { TokenAmount } from './TokenAmount'
import type { AssignmentRecord } from './types'

type AssignmentDialogProps = {
  open: boolean
  records: readonly AssignmentRecord[]
  total: number
  selectedIds: ReadonlySet<string>
  target: string | null
  remember: boolean
  onClose: () => void
  onToggle: (id: string) => void
  onTarget: (projectId: string | null) => void
  onRemember: (remember: boolean) => void
  onConfirm: () => void
}

export function AssignmentDialog({
  open,
  records,
  total,
  selectedIds,
  target,
  remember,
  onClose,
  onToggle,
  onTarget,
  onRemember,
  onConfirm,
}: AssignmentDialogProps): ReactElement {
  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={650}
      destroyOnHidden
      title="管理待归属用量"
      styles={{ body: { paddingTop: 0 }, mask: { backgroundColor: 'rgba(0, 0, 0, 0.58)' } }}
    >
      <p className="mt-0 mb-4 text-xs text-[var(--muted)]">
        {records.length} 条待归属 · <TokenAmount value={records.length === 0 ? null : total} /> Token
      </p>
      <p className="text-xs leading-relaxed text-[var(--muted)]">来源尚未确认项目身份。这部分用量已计入整体总计，可在核实后分配给项目。</p>
      <div className="rounded-lg bg-[var(--surface-warm)] px-[18px] py-4">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-3">
          <strong className="text-[13px]">分配待归属用量</strong>
          <span className="text-[11px] text-[var(--muted)]">仅修改选中记录；整体总量不变</span>
        </div>
        {records.length === 0 ? <p className="text-xs text-[var(--muted)]">演示记录均已归属。</p> : null}
        {records.map((record) => (
          <label key={record.id} className="flex items-center gap-3 border-t border-[var(--line)] py-2.5 text-xs">
            <Checkbox
              checked={selectedIds.has(record.id)}
              onChange={() => {
                onToggle(record.id)
              }}
            />
            <span className="min-w-0 flex-1">
              <span className="block">{record.name}</span>
              <small className="text-[var(--muted)]">
                {record.tool} · {record.model}
              </small>
            </span>
            <span className="shrink-0">
              <TokenAmount value={record.input + record.output} /> Token
            </span>
          </label>
        ))}
        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <Select
            aria-label="目标项目"
            className="min-w-[180px]"
            placeholder="选择目标项目"
            value={target}
            options={assignableProjects.map((project) => ({ value: project.value, label: project.label }))}
            onChange={(value: string) => {
              onTarget(value)
            }}
            allowClear
            onClear={() => {
              onTarget(null)
            }}
          />
          <Checkbox
            checked={remember}
            onChange={(event) => {
              onRemember(event.target.checked)
            }}
          >
            记住同一工作区的后续记录
          </Checkbox>
          <Button type="primary" disabled={records.length === 0} onClick={onConfirm}>
            确认归属
          </Button>
        </div>
      </div>
    </Modal>
  )
}
