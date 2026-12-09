import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { statDay } from '../../../usage/aggregate'
import type { CanonicalEvent } from '../../../usage/event'
import { listJsonlTree } from '../../list-session-files'
import { forEachLine } from '../../read-lines'
import type { Discovery, ParsedSessionFile, ReadBatch, SourceAdapter } from '../../types'
import { claudeSessionFromLine, claudeUserTitleFromLine, resolveSessionStamp, type SessionStamp } from '../../../usage/session-identity'
import { createClaudeLineParser, parseClaudeTranscript } from './parse'
import { createClaudeDurationParser } from './duration'

const sourceId = 'claude-sessions'
const timeZone = 'Asia/Shanghai'

export const claudeDescriptor = {
  toolId: 'claude-code',
  displayName: 'Claude Code',
  iconKey: 'claude',
  platforms: ['win32'],
  durationCapability: 'recorded-turn',
  accountingNote: 'Token 取自本地助手消息 usage（忽略结果汇总行）；耗时取自本地 turn_duration 记录。',
} as const

export function createClaudeAdapter(claudeHome: string): SourceAdapter {
  let cached: SessionRead | null = null
  function load(): SessionRead {
    cached ??= readTranscripts(claudeHome)
    return cached
  }
  return {
    descriptor: claudeDescriptor,
    discover() {
      cached = null
      const found = load()
      if (found.status === 'missing') {
        return [discovery('not-found', '没有找到 Claude Code 会话目录')]
      }
      if (found.status === 'denied') {
        return [discovery('denied', 'Claude Code 会话目录不能读取')]
      }
      return [discovery('readable', found.gaps > 0 ? `有 ${found.gaps} 条用量没有可靠身份或时间，未入账` : '')]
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
    listSessionFiles() {
      return listJsonlTree(path.join(claudeHome, 'projects'))
    },
    async parseSessionFile(filePath: string): Promise<ParsedSessionFile> {
      const parser = createClaudeLineParser(sourceId)
      const durationParser = createClaudeDurationParser(sourceId)
      let session: SessionStamp | null = null
      let title: string | null = null
      await forEachLine(filePath, (line) => {
        parser.push(line)
        durationParser.push(line)
        if (session === null) {
          session = claudeSessionFromLine(line)
        }
        if (title === null) {
          title = claudeUserTitleFromLine(line)
        }
      })
      const events = parser.finish().events
      return {
        events,
        evidence: [],
        durations: durationParser.finish({
          hasUsageEvents: events.length > 0,
          fallbackEndedAt: events[0]?.occurredAt ?? null,
        }),
        session: resolveSessionStamp('claude-code', filePath, session, events[0]?.occurredAt ?? null, title),
      }
    },
  }
}

function discovery(readability: Discovery['readability'], diagnostic: string): Discovery {
  return { sourceId, readability, version: null, diagnostic }
}

type SessionRead =
  | { readonly status: 'missing' }
  | { readonly status: 'denied' }
  | { readonly status: 'ready'; readonly events: readonly CanonicalEvent[]; readonly gaps: number }

function readTranscripts(claudeHome: string): SessionRead {
  const directory = path.join(claudeHome, 'projects')
  let names: string[]
  try {
    names = readdirSync(directory)
  } catch (error) {
    return { status: isMissing(error) ? 'missing' : 'denied' }
  }
  const events: CanonicalEvent[] = []
  let gaps = 0
  for (const file of collectJsonl(directory, names)) {
    let text: string
    try {
      text = readFileSync(file, 'utf8')
    } catch {
      gaps += 1
      continue
    }
    const parsed = parseClaudeTranscript(text, sourceId)
    events.push(...parsed.events)
    gaps += parsed.gaps
  }
  return { status: 'ready', events: collapse(events), gaps }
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
