import type { UpdateError, UpdateSnapshot, UpdateStatus } from '@shared/contracts/update-state'

export function updateProgressPercent(downloadedBytes: number, contentLength: number | null): number | null {
  if (contentLength === null || contentLength <= 0) {
    return null
  }
  return Math.min(100, Math.round((downloadedBytes / contentLength) * 100))
}

export function updateActionLabel(snapshot: UpdateSnapshot, options?: { checkingLabel?: string }): string | null {
  if (!snapshot.enabled) {
    return null
  }
  if (snapshot.status === 'available' || (snapshot.status === 'error' && snapshot.available !== null && snapshot.error !== 'check')) {
    return '立即更新'
  }
  if (snapshot.status === 'checking') {
    return options?.checkingLabel ?? '正在检查…'
  }
  return '检查更新'
}

export function updateHint(snapshot: UpdateSnapshot): string | null {
  if (!snapshot.enabled) {
    return '当前构建未启用在线更新。'
  }
  if (snapshot.lastManualCheck === 'upToDate' && snapshot.available === null) {
    return '已是最新版本。'
  }
  if (snapshot.status === 'error' && snapshot.error === 'check') {
    return '暂时无法检查更新，请稍后重试。'
  }
  if (snapshot.status === 'error' && snapshot.error === 'download') {
    return '下载失败，可再次尝试安装。'
  }
  if (snapshot.status === 'error' && snapshot.error === 'install') {
    return '安装失败，可再次尝试安装。'
  }
  if (snapshot.status === 'error' && snapshot.error === 'rejected') {
    return '安装包未通过签名校验，未开始安装。'
  }
  if (snapshot.status === 'downloading') {
    const percent = updateProgressPercent(snapshot.progress.downloadedBytes, snapshot.progress.contentLength)
    return percent === null ? '正在下载更新…' : `正在下载更新… ${percent}%`
  }
  if (snapshot.status === 'installing' || snapshot.status === 'restarting') {
    return '正在安装并重启…'
  }
  if (snapshot.available !== null) {
    return `发现新版本 ${snapshot.available.version}。`
  }
  return '联网时检查公开更新清单；不会上传用量。'
}

export function updateIsBusy(status: UpdateStatus): boolean {
  return status === 'checking' || status === 'downloading' || status === 'installing' || status === 'restarting'
}

export function updateHasAvailable(snapshot: UpdateSnapshot): boolean {
  return snapshot.enabled && snapshot.available !== null
}

export function updateErrorLabel(error: UpdateError): string {
  if (error === 'check') {
    return '检查失败'
  }
  if (error === 'download') {
    return '下载失败'
  }
  if (error === 'install') {
    return '安装失败'
  }
  return '签名校验失败'
}