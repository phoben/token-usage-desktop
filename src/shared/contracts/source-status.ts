export type ToolSourceTone = 'good' | 'warn' | 'muted'

export type ToolSourceStatus = {
  readonly toolId: string
  readonly displayName: string
  readonly iconKey: string
  readonly label: string
  readonly detail: string
  readonly tone: ToolSourceTone
  readonly accountingNote?: string
}

export function isToolSourceTone(value: unknown): value is ToolSourceTone {
  return value === 'good' || value === 'warn' || value === 'muted'
}

export function isToolSourceStatus(value: unknown): value is ToolSourceStatus {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const record = value as Record<string, unknown>
  return (
    typeof record.toolId === 'string' &&
    typeof record.displayName === 'string' &&
    typeof record.iconKey === 'string' &&
    typeof record.label === 'string' &&
    typeof record.detail === 'string' &&
    isToolSourceTone(record.tone) &&
    (record.accountingNote === undefined || typeof record.accountingNote === 'string')
  )
}

export function isToolSourceStatusList(value: unknown): value is readonly ToolSourceStatus[] {
  return Array.isArray(value) && value.every(isToolSourceStatus)
}