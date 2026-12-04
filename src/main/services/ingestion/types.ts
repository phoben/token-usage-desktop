import type { WorkspaceEvidence } from '../usage/attribution'
import type { SessionStamp } from '../usage/session-identity'
import type { CanonicalEvent } from '../usage/event'

export type EventEvidence = {
  readonly toolId: string
  readonly sourceId: string
  readonly eventKey: string
  readonly evidence: WorkspaceEvidence
}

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
  readonly evidence?: readonly EventEvidence[]
  readonly cursor: string | null
  readonly done: boolean
}

export type ListedSessionFile = {
  readonly path: string
  readonly size: number
  readonly mtimeMs: number
}

export type ParsedSessionFile = {
  readonly events: readonly CanonicalEvent[]
  readonly evidence: readonly EventEvidence[]
  readonly session?: SessionStamp | null
}

export type SourceAdapter = {
  readonly descriptor: ToolDescriptor
  discover(): readonly Discovery[]
  readBatch(sourceId: string, cursor: string | null): ReadBatch
  listSessionFiles?(): readonly ListedSessionFile[]
  parseSessionFile?(filePath: string): Promise<ParsedSessionFile>
}
