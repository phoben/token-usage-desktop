import { createHash } from 'node:crypto'
import type { Metric } from './metric'

export type CanonicalTurnDuration = {
  readonly toolId: string
  readonly sourceId: string
  readonly turnKey: string
  readonly sessionKey: string
  readonly endedAt: string
  readonly model: string | null
  readonly revision: number | null
  readonly duration: Metric
}

export type StoredTurnDuration = CanonicalTurnDuration

export function turnKey(toolId: string, nativeId: string): string {
  return createHash('sha256').update('turn').update('\0').update(toolId).update('\0').update(nativeId).digest('hex')
}