import type { AssignmentRecord, ProjectRow } from './types'

/** 演示样例。历史周、总量尚无完整统计，调用方应显示缺失，不能补零。 */
export const sampleProjects: readonly ProjectRow[] = [
  {
    id: 'aoy',
    name: '奥芸 ERP',
    sub: '主目录 + 2 个工作树 + 1 个克隆 · 2 款工具',
    tools: [
      { name: 'Codex', model: 'GPT-5', input: 184200, output: 32800, cache: 116400 },
      { name: 'Claude Code', model: 'Claude Sonnet', input: 74200, output: 19600, cache: 48900 },
    ],
  },
  {
    id: 'lingo',
    name: '译栈 LingoStack',
    sub: '1 个仓库 · 2 款工具',
    tools: [
      { name: 'Codex', model: 'GPT-5', input: 98200, output: 17400, cache: 62100 },
      { name: 'Claude Code', model: 'Claude Sonnet', input: 36000, output: 9200, cache: 21500 },
    ],
  },
  {
    id: 'edge',
    name: 'EdgeOne 平台',
    sub: '1 个仓库 · 1 款工具',
    tools: [{ name: 'Codex', model: 'GPT-5', input: 41200, output: 7800, cache: 26900 }],
  },
  {
    id: 'unassigned',
    name: '待归属',
    sub: '1 个工作区 · 归属待确认',
    tools: [{ name: 'Claude Code', model: 'Claude Sonnet', input: 12400, output: 2800, cache: 7200 }],
  },
]

export const sampleAssignments: readonly AssignmentRecord[] = [
  {
    id: 'workspace-1',
    name: '待确认工作区 A',
    tool: 'Claude Code',
    model: 'Claude Sonnet',
    workspace: '工作区 A',
    workspacePath: null,
    sessionLabel: null,
    statDay: '2026-12-03',
    occurredAt: '2026-12-03T01:00:00.000Z',
    hidden: false,
    input: 7400,
    output: 1600,
    cache: 4200,
    durationMs: null,
    durationUnsupported: true,
    total: 9000,
    assignedTo: null,
  },
  {
    id: 'workspace-2',
    name: '待确认工作区 B',
    tool: 'Claude Code',
    model: 'Claude Sonnet',
    workspace: '工作区 B',
    workspacePath: null,
    sessionLabel: null,
    statDay: '2026-12-03',
    occurredAt: '2026-12-03T01:02:00.000Z',
    hidden: false,
    input: 5000,
    output: 1200,
    cache: 3000,
    durationMs: null,
    durationUnsupported: true,
    total: 6200,
    assignedTo: null,
  },
]

export const toolOptions = [
  { value: 'all', label: '全部工具' },
  { value: 'Codex', label: 'Codex' },
  { value: 'Claude Code', label: 'Claude Code' },
] as const

export const modelOptions = [
  { value: 'all', label: '全部模型' },
  { value: 'GPT-5', label: 'GPT-5' },
  { value: 'Claude Sonnet', label: 'Claude Sonnet' },
] as const

export const assignableProjects = [
  { value: 'aoy', label: '奥芸 ERP' },
  { value: 'lingo', label: '译栈 LingoStack' },
  { value: 'edge', label: 'EdgeOne 平台' },
] as const

export function cloneSampleProjects(): ProjectRow[] {
  return structuredClone(sampleProjects) as ProjectRow[]
}

export function cloneSampleAssignments(): AssignmentRecord[] {
  return structuredClone(sampleAssignments) as AssignmentRecord[]
}
