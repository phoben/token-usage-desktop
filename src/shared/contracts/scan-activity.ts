export const scanActivities = ['idle', 'scanning', 'writing'] as const

export type ScanActivity = (typeof scanActivities)[number]

export function isScanActivity(value: unknown): value is ScanActivity {
  return value === 'idle' || value === 'scanning' || value === 'writing'
}

export const scanChannels = {
  activity: 'scan:activity',
  status: 'scan:status',
  readStatus: 'scan:read-status',
  updated: 'scan:updated',
  backfill: 'scan:backfill',
  sources: 'scan:sources',
  refresh: 'scan:refresh',
} as const
