import { readFileSync } from 'node:fs'
import path from 'node:path'
import type Database from 'better-sqlite3'

export type AgentStoreSidecar = {
  readonly cwd: string | null
  readonly title: string | null
}

export type AgentStoreChatMeta = {
  readonly agentId: string
  readonly title: string
  readonly createdAtMs: number | null
  readonly lastUsedModel: string | null
  readonly latestRootBlobId: string | null
}

export function readAcpSidecar(sessionDir: string): AgentStoreSidecar | null {
  try {
    const raw = readFileSync(path.join(sessionDir, 'meta.json'), 'utf8')
    const row = JSON.parse(raw) as Record<string, unknown>
    const cwd = typeof row.cwd === 'string' && row.cwd.length > 0 ? row.cwd : null
    const title = typeof row.title === 'string' && row.title.length > 0 ? row.title : null
    return { cwd, title }
  } catch {
    return null
  }
}

export function readChatMetaRow(db: Database.Database): AgentStoreChatMeta | null {
  let raw: string | Buffer
  try {
    const row = db.prepare("select value from meta where key = '0'").get() as { value: string | Buffer } | undefined
    if (row === undefined) {
      return null
    }
    raw = row.value
  } catch {
    return null
  }
  const text = typeof raw === 'string' ? raw : raw.toString('utf8')
  let jsonText = text
  if (/^[0-9a-f]+$/i.test(text) && text.length >= 20) {
    try {
      jsonText = Buffer.from(text, 'hex').toString('utf8')
    } catch {
      return null
    }
  }
  let record: Record<string, unknown>
  try {
    record = JSON.parse(jsonText) as Record<string, unknown>
  } catch {
    return null
  }
  const agentId = typeof record.agentId === 'string' ? record.agentId : ''
  if (agentId.length === 0) {
    return null
  }
  const title = typeof record.name === 'string' && record.name.length > 0 ? record.name : 'Cursor Agent'
  const createdAtMs = wholeMs(record.createdAt)
  const lastUsedModel = typeof record.lastUsedModel === 'string' ? record.lastUsedModel : null
  const latestRootBlobId =
    typeof record.latestRootBlobId === 'string' && record.latestRootBlobId.length > 0 ? record.latestRootBlobId : null
  return { agentId, title, createdAtMs, lastUsedModel, latestRootBlobId }
}

function wholeMs(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null
  }
  const rounded = Math.round(value)
  if (rounded <= 0) {
    return null
  }
  if (rounded < 1_000_000_000_000) {
    return rounded * 1000
  }
  return rounded
}