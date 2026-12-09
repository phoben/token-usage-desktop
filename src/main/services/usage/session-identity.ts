import { createHash } from 'node:crypto'
import path from 'node:path'

const titleLimit = 80

export type SessionStamp = {
  readonly sessionKey: string
  readonly startedAt: string
  readonly title: string
}

export function sessionKey(toolId: string, nativeId: string): string {
  return createHash('sha256').update('session').update('\0').update(toolId).update('\0').update(nativeId).digest('hex')
}

export function codexSessionFromLine(line: string): SessionStamp | null {
  if (!line.includes('session_meta')) {
    return null
  }
  const payload = payloadOf(line, 'session_meta')
  if (payload === null) {
    return null
  }
  const nativeId = text(payload.session_id) ?? text(payload.id)
  if (nativeId === null) {
    return null
  }
  return { sessionKey: sessionKey('codex', nativeId), startedAt: iso(payload.timestamp) ?? '', title: '' }
}

export function codexUserTitleFromLine(line: string): string | null {
  if (!line.includes('"role"')) {
    return null
  }
  const row = recordOf(line)
  const payload = isRecord(row?.payload) ? row.payload : null
  if (payload === null || payload.role !== 'user') {
    return null
  }
  return titleFromMessageText(readContentText(payload.content))
}

export function claudeSessionFromLine(line: string): SessionStamp | null {
  if (!line.includes('"sessionId"')) {
    return null
  }
  const row = recordOf(line)
  if (row === null) {
    return null
  }
  const nativeId = text(row.sessionId)
  if (nativeId === null) {
    return null
  }
  return { sessionKey: sessionKey('claude-code', nativeId), startedAt: iso(row.timestamp) ?? '', title: '' }
}

export function claudeUserTitleFromLine(line: string): string | null {
  const row = recordOf(line)
  if (row === null || row.type !== 'user' || !isRecord(row.message) || row.message.role !== 'user') {
    return null
  }
  return titleFromMessageText(readContentText(row.message.content))
}

export function resolveSessionStamp(
  toolId: string,
  filePath: string,
  found: SessionStamp | null,
  fallbackStartedAt: string | null,
  title: string | null,
): SessionStamp | null {
  const startedAt = found !== null && found.startedAt.length > 0 ? found.startedAt : fallbackStartedAt
  if (startedAt === null || startedAt.length === 0) {
    return null
  }
  const sessionTitle = title ?? ''
  if (found !== null) {
    return { sessionKey: found.sessionKey, startedAt, title: sessionTitle }
  }
  const base = path.basename(filePath, path.extname(filePath)).trim()
  if (base.length === 0) {
    return null
  }
  return { sessionKey: sessionKey(toolId, base), startedAt, title: sessionTitle }
}

function payloadOf(line: string, type: string): Record<string, unknown> | null {
  const row = recordOf(line)
  if (row === null || row.type !== type || !isRecord(row.payload)) {
    return null
  }
  return row.payload
}

function recordOf(line: string): Record<string, unknown> | null {
  try {
    const row: unknown = JSON.parse(line)
    return isRecord(row) ? row : null
  } catch {
    return null
  }
}

export function titleFromMessageText(textValue: string | null): string | null {
  if (textValue === null || textValue.includes('<environment_context>')) {
    return null
  }
  const line = textValue
    .split(/\r?\n/)
    .map((item) => item.trim())
    .find((item) => item.length > 0 && !item.startsWith('<'))
  if (line === undefined) {
    return null
  }
  const flat = line.replace(/\s+/g, ' ').trim()
  const chars = [...flat]
  if (chars.length <= titleLimit) {
    return flat
  }
  return `${chars.slice(0, titleLimit).join('')}…`
}

function readContentText(value: unknown): string | null {
  if (typeof value === 'string') {
    return value
  }
  if (!Array.isArray(value)) {
    return null
  }
  const parts = value.flatMap((item) => {
    if (!isRecord(item) || typeof item.text !== 'string') {
      return []
    }
    return [item.text]
  })
  return parts.length === 0 ? null : parts.join('\n')
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length === 0 ? null : trimmed
}

function iso(value: unknown): string | null {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
    return null
  }
  return new Date(value).toISOString()
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
