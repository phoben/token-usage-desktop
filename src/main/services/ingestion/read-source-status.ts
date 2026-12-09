import { isInsideDirectory } from '../../directory-exclusion'
import type { ToolSourceStatus } from '../../../shared/contracts/source-status'
import { sessionParserVersion } from './parser-version'
import { sessionPathHash } from './session-scan'
import type { CheckpointStore } from './source-file-store'
import type { Discovery, ListedSessionFile, SourceAdapter, SourceReadability } from './types'

export function readToolSourceStatuses(
  adapters: readonly SourceAdapter[],
  checkpoints: CheckpointStore,
  options?: {
    readonly excludedDirectories?: readonly string[]
    readonly parserVersion?: number
  },
): readonly ToolSourceStatus[] {
  const parserVersion = options?.parserVersion ?? sessionParserVersion
  const excluded = options?.excludedDirectories ?? []
  return adapters.map((adapter) => presentAdapterStatus(adapter, checkpoints, parserVersion, excluded))
}

function presentAdapterStatus(
  adapter: SourceAdapter,
  checkpoints: CheckpointStore,
  parserVersion: number,
  excluded: readonly string[],
): ToolSourceStatus {
  const base = {
    toolId: adapter.descriptor.toolId,
    displayName: adapter.descriptor.displayName,
    iconKey: adapter.descriptor.iconKey,
    ...(adapter.descriptor.accountingNote === undefined
      ? {}
      : { accountingNote: adapter.descriptor.accountingNote }),
  }
  let discoveries: readonly Discovery[]
  try {
    discoveries = adapter.discover()
  } catch {
    return { ...base, label: '暂不可用', detail: '来源检查没有完成', tone: 'muted' }
  }
  const discovery = discoveries[0]
  if (discovery === undefined) {
    return { ...base, label: '暂不可用', detail: '来源检查没有完成', tone: 'muted' }
  }
  if (discovery.readability !== 'readable') {
    return { ...base, ...labelForReadability(discovery.readability, discovery.diagnostic) }
  }
  const listed = listSessionFiles(adapter)
  const scoped = listed.filter((file) => !isExcludedPath(file.path, excluded))
  const pending = scoped.filter((file) => !isFileIndexed(checkpoints, adapter.descriptor.toolId, file, parserVersion)).length
  if (pending > 0) {
    const detail =
      discovery.diagnostic.length > 0
        ? `今天可查询，较早记录仍可能补入。${discovery.diagnostic}`
        : '今天可查询，较早记录仍可能补入'
    return { ...base, label: '历史回填中', detail, tone: 'warn' }
  }
  if (scoped.length === 0) {
    const detail = discovery.diagnostic.length > 0 ? discovery.diagnostic : '来源可读，尚未发现会话记录'
    return { ...base, label: '来源可读', detail, tone: 'warn' }
  }
  const detail = discovery.diagnostic.length > 0 ? discovery.diagnostic : '可读来源已扫描'
  return { ...base, label: '来源已扫描', detail, tone: 'good' }
}

function labelForReadability(readability: SourceReadability, diagnostic: string): Pick<ToolSourceStatus, 'label' | 'detail' | 'tone'> {
  const detail = diagnostic.length > 0 ? diagnostic : fallbackDetail(readability)
  if (readability === 'not-found') {
    return { label: '未找到来源', detail, tone: 'muted' }
  }
  if (readability === 'denied') {
    return { label: '无法读取', detail, tone: 'warn' }
  }
  return { label: '暂不可用', detail, tone: 'muted' }
}

function fallbackDetail(readability: SourceReadability): string {
  if (readability === 'not-found') {
    return '本机没有找到该工具的会话目录'
  }
  if (readability === 'denied') {
    return '会话目录当前不可读'
  }
  return '来源检查没有完成'
}

function listSessionFiles(adapter: SourceAdapter): readonly ListedSessionFile[] {
  const list = adapter.listSessionFiles
  if (list === undefined) {
    return []
  }
  try {
    return list()
  } catch {
    return []
  }
}

function isExcludedPath(filePath: string, excluded: readonly string[]): boolean {
  return excluded.some((directory) => isInsideDirectory(directory, filePath))
}

function isFileIndexed(
  checkpoints: CheckpointStore,
  toolId: string,
  file: ListedSessionFile,
  parserVersion: number,
): boolean {
  const saved = checkpoints.get(toolId, sessionPathHash(file.path))
  return saved !== null && saved.complete && saved.parserVersion === parserVersion && saved.size === file.size && saved.mtimeMs === file.mtimeMs
}