import type { SourceAdapter } from './types'

/**
 * 生产环境允许采集的 toolId。准入条件见 `.trellis/spec/backend/tool-source-adapter.md` §2.1。
 * 未列入的工具不得进入 `productionAdapters`，即便 `sources/<tool>/` 已有实现。
 */
export const PRODUCTION_TOOL_ALLOWLIST = ['codex', 'claude-code', 'grok', 'antigravity'] as const

export type ProductionToolId = (typeof PRODUCTION_TOOL_ALLOWLIST)[number]

export function isProductionToolId(toolId: string): toolId is ProductionToolId {
  return (PRODUCTION_TOOL_ALLOWLIST as readonly string[]).includes(toolId)
}

/**
 * 校验并固定生产注册表顺序：拒绝未准入适配器，并保证 allowlist 每项都有实现。
 */
export function finalizeProductionAdapters(
  candidates: readonly SourceAdapter[],
): readonly SourceAdapter[] {
  const byId = new Map<string, SourceAdapter>()
  for (const adapter of candidates) {
    const { toolId } = adapter.descriptor
    if (!isProductionToolId(toolId)) {
      throw new Error(
        `工具「${toolId}」未通过生产准入（PRODUCTION_TOOL_ALLOWLIST）。` +
          '本地来源须能稳定提供 PRD 要求的入账 token 分量；见 tool-source-adapter.md §2.1。',
      )
    }
    if (byId.has(toolId)) {
      throw new Error(`重复的生产适配器 toolId: ${toolId}`)
    }
    byId.set(toolId, adapter)
  }
  for (const toolId of PRODUCTION_TOOL_ALLOWLIST) {
    if (!byId.has(toolId)) {
      throw new Error(`缺少生产适配器实现: ${toolId}`)
    }
  }
  return PRODUCTION_TOOL_ALLOWLIST.map((toolId) => byId.get(toolId)!)
}