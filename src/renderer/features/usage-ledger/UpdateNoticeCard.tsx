import type { ReactElement } from 'react'
import { Button, Progress } from 'antd'
import type { UpdateSnapshot } from '@shared/contracts/update-state'
import { CloseIcon, UpdateAvailableIcon } from './icons'
import { updateHint, updateIsBusy, updateProgressPercent } from './update-settings'
import { UpdateVersionSummary } from './UpdateVersionSummary'

type UpdateNoticeCardProps = {
  open: boolean
  snapshot: UpdateSnapshot
  onDismiss: () => void
  onUpdate: () => void
}

export function UpdateNoticeCard({ open, snapshot, onDismiss, onUpdate }: UpdateNoticeCardProps): ReactElement | null {
  if (!open || !snapshot.enabled || snapshot.available === null) {
    return null
  }

  const busy = updateIsBusy(snapshot.status)
  const progress = updateProgressPercent(snapshot.progress.downloadedBytes, snapshot.progress.contentLength)
  const hint = updateHint(snapshot)

  return (
    <aside className="update-notice-card ledger-no-drag" role="status" aria-live="polite">
      <button type="button" className="update-notice-close" aria-label="关闭更新提醒" disabled={busy} onClick={onDismiss}>
        <CloseIcon className="h-3.5 w-3.5" />
      </button>
      <div className="update-notice-head">
        <UpdateAvailableIcon className="update-notice-icon h-[18px] w-[18px] shrink-0" />
        <div className="min-w-0">
          <p className="update-notice-title">发现新版本</p>
          <p className="update-notice-subtitle">当前版本 {snapshot.currentVersion}</p>
        </div>
      </div>
      <UpdateVersionSummary available={snapshot.available} />
      {snapshot.status === 'downloading' ? (
        <div className="update-notice-progress">
          <p className="update-notice-hint">正在下载更新…</p>
          <Progress
            percent={progress ?? 0}
            size="small"
            status="active"
            showInfo={progress !== null}
            aria-label={progress === null ? '正在下载更新' : `正在下载更新 ${progress}%`}
          />
        </div>
      ) : hint !== null && snapshot.status !== 'available' ? (
        <p className="update-notice-hint">{hint}</p>
      ) : null}
      <div className="update-notice-actions">
        <Button size="small" onClick={onDismiss} disabled={busy}>
          稍后
        </Button>
        <Button type="primary" size="small" onClick={onUpdate} loading={busy}>
          立即更新
        </Button>
      </div>
    </aside>
  )
}