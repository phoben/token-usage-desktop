export type UpdateStatus =
  | 'disabled'
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'installing'
  | 'restarting'
  | 'error'

export type UpdateCheckSource = 'automatic' | 'manual'

export type UpdateError = 'check' | 'download' | 'install' | 'rejected'

export type UpdateAvailable = {
  readonly version: string
  readonly date: string | null
  readonly notes: string
}

export type UpdateProgress = {
  readonly downloadedBytes: number
  readonly contentLength: number | null
}

export type UpdateSnapshot = {
  readonly enabled: boolean
  readonly currentVersion: string
  readonly status: UpdateStatus
  readonly available: UpdateAvailable | null
  readonly progress: UpdateProgress
  readonly error: UpdateError | null
  readonly lastManualCheck: 'upToDate' | null
}