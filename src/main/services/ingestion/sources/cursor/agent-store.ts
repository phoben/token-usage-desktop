import Database from 'better-sqlite3'
import { readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import type { CanonicalEvent } from '../../../usage/event'
import type { WorkspaceEvidence } from '../../../usage/attribution'
import type { SessionStamp } from '../../../usage/session-identity'
import { resolveSessionStamp, sessionKey } from '../../../usage/session-identity'
import { evidenceFromComposer, evidenceFromDirectory } from '../shared/path-evidence'
import { readAcpSidecar, readChatMetaRow } from './agent-store-meta'
import { blobIdHex, conversationStartedMs, parseProtobufFields, turnTimestampsMs } from './protobuf'
import {
  cursorAgentStoreSourceId,
  decodePromptMessage,
  promptUsageFromMessages,
  promptUsageToEvents,
} from './parse-prompt-usage'

const toolId = 'cursor'

export type AgentStoreParse = {
  readonly events: readonly CanonicalEvent[]
  readonly evidence: readonly WorkspaceEvidence[]
  readonly session: SessionStamp | null
  readonly gaps: number
}

export function parseCursorAgentStore(storePath: string): AgentStoreParse {
  const sessionDir = path.dirname(storePath)
  const sidecar = readAcpSidecar(sessionDir)
  const db = new Database(storePath, { readonly: true, fileMustExist: true })
  try {
    const chatMeta = readChatMetaRow(db)
    if (chatMeta === null || chatMeta.latestRootBlobId === null) {
      return empty()
    }
    const rootRow = db.prepare('select data from blobs where id = ?').get(chatMeta.latestRootBlobId) as
      | { data: Buffer }
      | undefined
    if (rootRow === undefined) {
      return empty()
    }
    const rootFields = parseProtobufFields(rootRow.data)
    const promptIds = rootFields
      .get(1)
      ?.filter((value): value is Buffer => Buffer.isBuffer(value))
      .map((value) => blobIdHex(value))
    if (promptIds === undefined || promptIds.length === 0) {
      return empty()
    }
    const messages = []
    for (const blobId of promptIds) {
      const blob = db.prepare('select data from blobs where id = ?').get(blobId) as { data: Buffer } | undefined
      if (blob === undefined) {
        continue
      }
      const decoded = decodePromptMessage(blob.data.toString('utf8'))
      if (decoded !== null) {
        messages.push(decoded)
      }
    }
    const turnMs = turnTimestampsMs(rootFields)
    const startedMs = conversationStartedMs(rootFields) ?? chatMeta.createdAtMs
    const parsed = promptUsageFromMessages(messages, turnMs, startedMs, chatMeta.lastUsedModel)
    const events = promptUsageToEvents(parsed.turns)
    const cwd = sidecar?.cwd ?? null
    const title = sidecar?.title ?? chatMeta.title
    const evidence = workspaceEvidence(chatMeta.agentId, title, cwd)
    const session = resolveSessionStamp(
      toolId,
      storePath,
      {
        sessionKey: sessionKey(toolId, chatMeta.agentId),
        startedAt: startedMs !== null ? new Date(startedMs).toISOString() : events[0]?.occurredAt ?? '',
        title: title.slice(0, 80),
      },
      events[0]?.occurredAt ?? null,
      title,
    )
    return {
      events,
      evidence: events.map(() => evidence),
      session: events.length > 0 ? session : null,
      gaps: parsed.gaps,
    }
  } finally {
    db.close()
  }
}

export function listAgentStoreFiles(acpRoot: string, chatsRoot: string): { path: string; size: number; mtimeMs: number }[] {
  const files: { path: string; size: number; mtimeMs: number }[] = []
  collectStoreFiles(acpRoot, files, 2)
  collectStoreFiles(chatsRoot, files, 3)
  return files
}

function collectStoreFiles(
  root: string,
  files: { path: string; size: number; mtimeMs: number }[],
  depth: number,
): void {
  let names: string[]
  try {
    names = readdirSync(root)
  } catch {
    return
  }
  for (const name of names) {
    const child = path.join(root, name)
    let info: ReturnType<typeof statSync>
    try {
      info = statSync(child)
    } catch {
      continue
    }
    if (info.isFile() && name === 'store.db' && info.size > 0) {
      files.push({ path: child, size: info.size, mtimeMs: Math.round(info.mtimeMs) })
      continue
    }
    if (info.isDirectory() && depth > 0) {
      collectStoreFiles(child, files, depth - 1)
    }
  }
}

function workspaceEvidence(agentId: string, title: string, cwd: string | null): WorkspaceEvidence {
  if (cwd !== null) {
    return evidenceFromDirectory(cwd)
  }
  return evidenceFromComposer(agentId, title, null)
}

function empty(): AgentStoreParse {
  return { events: [], evidence: [], session: null, gaps: 0 }
}

export { cursorAgentStoreSourceId }