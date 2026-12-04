import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { SessionStamp } from '../../../usage/session-identity'
import { sessionKey } from '../../../usage/session-identity'
import { evidenceFromDirectory } from '../shared/path-evidence'
import type { WorkspaceEvidence } from '../../../usage/attribution'

export type GrokSessionMeta = {
  readonly sessionId: string
  readonly cwd: string | null
  readonly title: string | null
  readonly startedAt: string | null
}

export function readGrokSessionMeta(updatesPath: string): GrokSessionMeta | null {
  const sessionDir = path.dirname(updatesPath)
  const summaryPath = path.join(sessionDir, 'summary.json')
  let text: string
  try {
    text = readFileSync(summaryPath, 'utf8')
  } catch {
    return null
  }
  let row: unknown
  try {
    row = JSON.parse(text) as unknown
  } catch {
    return null
  }
  if (typeof row !== 'object' || row === null || Array.isArray(row)) {
    return null
  }
  const record = row as Record<string, unknown>
  const info = record.info
  const sessionId = textField(info, 'id') ?? textField(record, 'id')
  if (sessionId === null) {
    return null
  }
  const cwd = textField(info, 'cwd')
  const title = textField(record, 'generated_title') ?? textField(record, 'session_summary')
  const startedAt = textField(record, 'created_at')
  return { sessionId, cwd, title, startedAt }
}

export function grokSessionStamp(meta: GrokSessionMeta | null, fallbackStartedAt: string | null): SessionStamp | null {
  if (meta === null) {
    return null
  }
  return {
    sessionKey: sessionKey('grok', meta.sessionId),
    startedAt: meta.startedAt ?? fallbackStartedAt ?? '',
    title: scrubTitle(meta.title),
  }
}

export function grokWorkspaceEvidence(meta: GrokSessionMeta | null): WorkspaceEvidence | null {
  if (meta === null || meta.cwd === null) {
    return null
  }
  return evidenceFromDirectory(meta.cwd)
}

function scrubTitle(title: string | null): string {
  if (title === null || title.length === 0) {
    return ''
  }
  return title.length > 80 ? `${title.slice(0, 77)}…` : title
}

function textField(container: unknown, key: string): string | null {
  if (typeof container !== 'object' || container === null || Array.isArray(container)) {
    return null
  }
  const value = (container as Record<string, unknown>)[key]
  return typeof value === 'string' && value.length > 0 ? value : null
}