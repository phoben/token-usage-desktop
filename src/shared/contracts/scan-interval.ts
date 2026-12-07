export const scanModes = ['live', 'standard', 'delayed'] as const

export type ScanMode = (typeof scanModes)[number]

export const liveScanIntervalMs: number = 60_000
export const standardScanIntervalMs: number = 120_000
export const delayedScanIntervalMs: number = 300_000

export function isScanMode(value: unknown): value is ScanMode {
  return value === 'live' || value === 'standard' || value === 'delayed'
}

export function parseScanMode(value: unknown): ScanMode {
  if (!isScanMode(value)) {
    throw new Error('扫描间隔无效')
  }
  return value
}

export function scanIntervalMs(mode: ScanMode): number {
  if (mode === 'live') {
    return liveScanIntervalMs
  }
  if (mode === 'delayed') {
    return delayedScanIntervalMs
  }
  return standardScanIntervalMs
}
