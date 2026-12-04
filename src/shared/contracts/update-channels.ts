import type { UpdateCheckSource, UpdateSnapshot } from './update-state'

export const updateChannels = {
  state: 'update:state',
  check: 'update:check',
  install: 'update:install',
  changed: 'update:changed',
} as const

export type UpdateCheckPayload = {
  readonly source: UpdateCheckSource
}

export function isUpdateCheckPayload(value: unknown): value is UpdateCheckPayload {
  if (value === null || typeof value !== 'object') {
    return false
  }
  const source = (value as UpdateCheckPayload).source
  return source === 'automatic' || source === 'manual'
}

export function isUpdateSnapshot(value: unknown): value is UpdateSnapshot {
  if (value === null || typeof value !== 'object') {
    return false
  }
  const record = value as UpdateSnapshot
  return typeof record.enabled === 'boolean' && typeof record.currentVersion === 'string' && typeof record.status === 'string'
}