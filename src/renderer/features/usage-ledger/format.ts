import type { ToolEntry, UsageTotals } from './types'

export const emptyTotals = (): UsageTotals => ({ input: 0, output: 0, cache: 0, total: 0 })

export function sumTools(tools: readonly ToolEntry[]): UsageTotals {
  return tools.reduce<UsageTotals>((total, tool) => {
    total.input += tool.input
    total.output += tool.output
    total.cache += tool.cache
    total.total += tool.input + tool.output
    return total
  }, emptyTotals())
}

export function addTotals(left: UsageTotals, right: UsageTotals): UsageTotals {
  return {
    input: left.input + right.input,
    output: left.output + right.output,
    cache: left.cache + right.cache,
    total: left.total + right.total,
  }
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
