import type { ReactElement } from 'react'
import { Button, Modal } from 'antd'
import type { UpdateAvailable } from '@shared/contracts/update-state'
import { updateHint, updateIsBusy, updateProgressPercent } from './update-settings'
import type { UpdateSnapshot } from '@shared/contracts/update-state'

type UpdateConfirmDialogProps = {
  open: boolean
  snapshot: UpdateSnapshot
  onClose: () => void
  onConfirm: () => void
}

export function UpdateConfirmDialog({ open, snapshot, onClose, onConfirm }: UpdateConfirmDialogProps): ReactElement | null {
  if (!snapshot.enabled || snapshot.available === null) {
    return null
  }

  const busy = updateIsBusy(snapshot.status)
  const progress = updateProgressPercent(snapshot.progress.downloadedBytes, snapshot.progress.contentLength)

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title="安装更新"
      destroyOnHidden
      footer={
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={busy}>
            稍后
          </Button>
          <Button type="primary" onClick={onConfirm} loading={busy} disabled={busy && snapshot.status !== 'available'}>
            立即更新
          </Button>
        </div>
      }
    >
      <UpdateDetails available={snapshot.available} />
      <p className="mb-0 mt-3 text-xs leading-relaxed text-[var(--muted)]">{updateHint(snapshot)}</p>
      {snapshot.status === 'downloading' && progress !== null ? (
        <p className="mb-0 mt-2 text-xs text-[var(--meta)]">下载进度 {progress}%</p>
      ) : null}
    </Modal>
  )
}

function UpdateDetails({ available }: { available: UpdateAvailable }): ReactElement {
  return (
    <div className="text-sm">
      <p className="mb-1 mt-0 font-medium">版本 {available.version}</p>
      {available.date !== null ? <p className="mb-2 mt-0 text-xs text-[var(--meta)]">{available.date}</p> : null}
      {available.notes.trim().length > 0 ? (
        <p className="mb-0 mt-0 whitespace-pre-wrap text-xs leading-relaxed text-[var(--muted)]">{available.notes}</p>
      ) : (
        <p className="mb-0 mt-0 text-xs text-[var(--meta)]">本次更新未附带额外说明。</p>
      )}
    </div>
  )
}