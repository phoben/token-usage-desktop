import type { ToolEntry, UsageTotals } from './types'

export const emptyTotals = (): UsageTotals => ({ input: 0, output: 0, cache: 0, total: 0 })

export function sumTools(tools: readonly ToolEntry[]): UsageTotals {
  let input = 0
  let output = 0
  let cache = 0
  let total = 0
  for (const tool of tools) {
    input += tool.input
    output += tool.output
    cache += tool.cache
    total += tool.input + tool.output
  }
  return { input, output, cache, total }
}

export function addTotals(left: UsageTotals, right: UsageTotals): UsageTotals {
  return {
    input: addNumber(left.input, right.input),
    output: addNumber(left.output, right.output),
    cache: addNumber(left.cache, right.cache),
    total: addNumber(left.total, right.total),
  }
}

function addNumber(left: number | null, right: number | null): number | null {
  if (left === null || right === null) {
    return null
  }
  return left + right
}

export function formatToken(value: number): string {
  if (value > 1_000_000) {
    return `${Number((value / 1_000_000).toFixed(1))}M`
  }
  return value.toLocaleString('zh-CN')
}

export function optionLabel(options: readonly { value: string; label: string }[], value: string): string {
  return options.find((option) => option.value === value)?.label ?? value
}
