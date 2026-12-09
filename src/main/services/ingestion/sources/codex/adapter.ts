import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { statDay } from '../../../usage/aggregate'
import type { WorkspaceEvidence } from '../../../usage/attribution'
import type { CanonicalEvent } from '../../../usage/event'
import { forEachLine } from '../../read-lines'
import { listJsonlTree } from '../../list-session-files'
import type { Discovery, ListedSessionFile, ParsedSessionFile, ReadBatch, SourceAdapter } from '../../types'
import { codexSessionFromLine, codexUserTitleFromLine, resolveSessionStamp, type SessionStamp } from '../../../usage/session-identity'
import { readSessionEvidence, sessionEvidenceFromLine } from './identity'
import { createCodexLineParser, parseCodexRollout } from './parse'
import { createCodexDurationParser } from './duration'

const sourceId = 'codex-sessions'
const timeZone = 'Asia/Shanghai'
const sessionFolders = ['sessions', 'archived_sessions']

export const codexDescriptor = {
  toolId: 'codex',
  displayName: 'Codex',
  iconKey: 'codex',
  platforms: ['win32'],
  durationCapability: 'recorded-turn',
  accountingNote: 'Token 取自本地 token_usage_record（忽略累计汇总与镜像行）；耗时取自会话原生完成事件时长。',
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
      const todayItems = found.linked.filter((item) => statDay(item.event.occurredAt, timeZone) === today)
      const historyItems = found.linked.filter((item) => statDay(item.event.occurredAt, timeZone) !== today)
      if (cursor === null) {
        return batch(todayItems, 'history', false)
      }
      if (cursor === 'history') {
        return batch(historyItems, null, true)
      }
      return { events: [], evidence: [], cursor: null, done: true }
    },
    listSessionFiles(): ListedSessionFile[] {
      const files: ListedSessionFile[] = []
      for (const folder of sessionFolders) {
        files.push(...listJsonlTree(path.join(codexHome, folder)))
      }
      return files
    },
    async parseSessionFile(filePath: string): Promise<ParsedSessionFile> {
      const parser = createCodexLineParser(sourceId)
      const durationParser = createCodexDurationParser(sourceId)
      let found: WorkspaceEvidence | null = null
      let session: SessionStamp | null = null
      let title: string | null = null
      await forEachLine(filePath, (line) => {
        parser.push(line)
        durationParser.push(line)
        if (found === null) {
          found = sessionEvidenceFromLine(line)
        }
        if (session === null) {
          session = codexSessionFromLine(line)
        }
        if (title === null) {
          title = codexUserTitleFromLine(line)
        }
      })
      const parsed = parser.finish()
      const evidence = found
      const resolvedSession = resolveSessionStamp('codex', filePath, session, parsed.events[0]?.occurredAt ?? null, title)
      return {
        events: parsed.events,
        evidence:
          evidence === null
            ? []
            : parsed.events.map((event) => ({
                toolId: event.toolId,
                sourceId: event.sourceId,
                eventKey: event.eventKey,
                evidence,
              })),
        durations: durationParser.finish(resolvedSession?.sessionKey ?? null),
        session: resolvedSession,
      }
    },
  }
}

function discovery(readability: Discovery['readability'], version: string | null, diagnostic: string): Discovery {
  return { sourceId, readability, version, diagnostic }
}

type LinkedEvent = {
  readonly event: CanonicalEvent
  readonly evidence: WorkspaceEvidence | null
}

function batch(items: readonly LinkedEvent[], cursor: string | null, done: boolean): ReadBatch {
  return {
    events: items.map((item) => item.event),
    evidence: items.flatMap((item) =>
      item.evidence === null
        ? []
        : [{ toolId: item.event.toolId, sourceId: item.event.sourceId, eventKey: item.event.eventKey, evidence: item.evidence }],
    ),
    cursor,
    done,
  }
}

type SessionRead =
  | { readonly status: 'missing' }
  | { readonly status: 'denied' }
  | { readonly status: 'ready'; readonly linked: readonly LinkedEvent[]; readonly version: string | null; readonly gaps: number }

function readSessionFiles(codexHome: string): SessionRead {
  let sawDirectory = false
  let denied = false
  const linked: LinkedEvent[] = []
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
      const evidence = readSessionEvidence(text)
      for (const event of parsed.events) {
        linked.push({ event, evidence })
      }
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
    linked: collapseLinked(linked),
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
    // 整目录读入内存的旧路径仍跳过 30 MB 以上的文件。正式扫描使用 listSessionFiles，不因大小跳过。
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

function collapseLinked(items: readonly LinkedEvent[]): LinkedEvent[] {
  const byKey = new Map<string, LinkedEvent>()
  for (const item of items) {
    const existing = byKey.get(item.event.eventKey)
    if (existing === undefined || (item.event.revision ?? 0) >= (existing.event.revision ?? 0)) {
      byKey.set(item.event.eventKey, item)
    }
  }
  return [...byKey.values()]
}

function isMissing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
}
