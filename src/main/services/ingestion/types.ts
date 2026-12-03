import type { CanonicalEvent } from '../usage/event'

export type ToolDescriptor = {
  readonly toolId: string
  readonly displayName: string
  readonly iconKey: string
  readonly platforms: readonly string[]
}

export type SourceReadability = 'readable' | 'not-found' | 'denied' | 'unsupported'

export type Discovery = {
  readonly sourceId: string
  readonly readability: SourceReadability
  readonly version: string | null
  readonly diagnostic: string
}

export type ReadBatch = {
  readonly events: readonly CanonicalEvent[]
  readonly cursor: string | null
  readonly done: boolean
}

export type SourceAdapter = {
  readonly descriptor: ToolDescriptor
  discover(): readonly Discovery[]
  readBatch(sourceId: string, cursor: string | null): ReadBatch
}
