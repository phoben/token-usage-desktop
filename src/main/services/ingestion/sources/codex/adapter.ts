import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { statDay } from '../../../usage/aggregate'
import type { CanonicalEvent } from '../../../usage/event'
import type { Discovery, ReadBatch, SourceAdapter } from '../../types'
import { parseCodexRollout } from './parse'

const sourceId = 'codex-sessions'
const timeZone = 'Asia/Shanghai'
const sessionFolders = ['sessions', 'archived_sessions']

export const codexDescriptor = {
  toolId: 'codex',
  displayName: 'Codex',
  iconKey: 'codex',
  platforms: ['win32'],
} as const

export function createCodexAdapter(codexHome: string): SourceAdapter {
  let cached: SessionRead | null = null
  function load(): SessionRead {
    cached ??= readSessionFiles(codexHome)
    return cached
  }
  return {
    descriptor: codexDescriptor,
    discover() {
      cached = null
      const found = load()
      if (found.status === 'missing') {
        return [discovery('not-found', null, '没有找到 Codex 会话目录')]
      }
      if (found.status === 'denied') {
        return [discovery('denied', null, 'Codex 会话目录不能读取')]
      }
      return [discovery('readable', found.version, found.gaps > 0 ? `有 ${found.gaps} 条用量没有可靠身份或时间，未入账` : '')]
    },
    readBatch(requestedSource, cursor): ReadBatch {
      if (requestedSource !== sourceId) {
        return { events: [], cursor: null, done: true }
      }
      const found = load()
      if (found.status !== 'ready') {
        return { events: [], cursor: null, done: true }
      }
      const today = statDay(new Date().toISOString(), timeZone)
      const todayEvents = found.events.filter((event) => statDay(event.occurredAt, timeZone) === today)
      const historyEvents = found.events.filter((event) => statDay(event.occurredAt, timeZone) !== today)
      if (cursor === null) {
        return { events: todayEvents, cursor: 'history', done: false }
      }
      if (cursor === 'history') {
        return { events: historyEvents, cursor: null, done: true }
      }
      return { events: [], cursor: null, done: true }
    },
  }
}

function discovery(readability: Discovery['readability'], version: string | null, diagnostic: string): Discovery {
  return { sourceId, readability, version, diagnostic }
}

type SessionRead =
  | { readonly status: 'missing' }
  | { readonly status: 'denied' }
  | { readonly status: 'ready'; readonly events: readonly CanonicalEvent[]; readonly version: string | null; readonly gaps: number }

function readSessionFiles(codexHome: string): SessionRead {
  let sawDirectory = false
  let denied = false
  const events: CanonicalEvent[] = []
  const versions = new Set<string>()
  let gaps = 0
  for (const folder of sessionFolders) {
    const directory = path.join(codexHome, folder)
    let names: string[]
    try {
      names = readdirSync(directory)
      sawDirectory = true
    } catch (error) {
      if (isMissing(error)) {
        continue
      }
      denied = true
      continue
    }
    for (const file of collectJsonl(directory, names)) {
      let text: string
      try {
        text = readFileSync(file, 'utf8')
      } catch {
        gaps += 1
        continue
      }
      const parsed = parseCodexRollout(text, sourceId)
      events.push(...parsed.events)
      gaps += parsed.gaps
      const version = readCliVersion(text)
      if (version !== null) {
        versions.add(version)
      }
    }
  }
  if (!sawDirectory) {
    return { status: denied ? 'denied' : 'missing' }
  }
  return {
    status: 'ready',
    events: collapse(events),
    version: versions.size === 0 ? null : [...versions].sort().join(', '),
    gaps,
  }
}

function collectJsonl(directory: string, names: readonly string[]): string[] {
  const files: string[] = []
  for (const name of names) {
    const child = path.join(directory, name)
    let info: ReturnType<typeof statSync>
    try {
      info = statSync(child)
    } catch {
      continue
    }
    if (info.isDirectory()) {
      let nested: string[]
      try {
        nested = readdirSync(child)
      } catch {
        continue
      }
      files.push(...collectJsonl(child, nested))
      continue
    }
    if (name.endsWith('.jsonl') && info.isFile() && info.size > 0 && info.size < 30_000_000) {
      files.push(child)
    }
  }
  return files
}

function readCliVersion(jsonl: string): string | null {
  for (const line of jsonl.split('\n')) {
    if (!line.includes('session_meta')) {
      continue
    }
    let row: unknown
    try {
      row = JSON.parse(line) as unknown
    } catch {
      continue
    }
    if (typeof row !== 'object' || row === null || Array.isArray(row)) {
      continue
    }
    const record = row as Record<string, unknown>
    if (record.type !== 'session_meta' || typeof record.payload !== 'object' || record.payload === null) {
      continue
    }
    const version = (record.payload as Record<string, unknown>).cli_version
    if (typeof version === 'string' && /^[0-9][0-9A-Za-z._-]{0,24}$/.test(version)) {
      return version
    }
  }
  return null
}

function collapse(events: readonly CanonicalEvent[]): CanonicalEvent[] {
  const byKey = new Map<string, CanonicalEvent>()
  for (const event of events) {
    const existing = byKey.get(event.eventKey)
    if (existing === undefined || (event.revision ?? 0) >= (existing.revision ?? 0)) {
      byKey.set(event.eventKey, event)
    }
  }
  return [...byKey.values()]
}

function isMissing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
}
