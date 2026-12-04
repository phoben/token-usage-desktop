import { useEffect, useState } from 'react'

export type LedgerChartTheme = {
  readonly info: string
  readonly success: string
  readonly warn: string
  readonly peak: string
  readonly muted: string
  readonly meta: string
  readonly border: string
  readonly surface: string
  readonly fg: string
}

const fallbackTheme: LedgerChartTheme = {
  info: '#57c1ff',
  success: 'hsl(151, 59%, 59%)',
  warn: 'hsl(43, 100%, 60%)',
  peak: 'hsl(0, 72%, 62%)',
  muted: '#9c9c9d',
  meta: '#6a6b6c',
  border: 'rgba(255, 255, 255, 0.06)',
  surface: '#101111',
  fg: '#f9f9f9',
}

export function readLedgerChartTheme(): LedgerChartTheme {
  if (typeof document === 'undefined') {
    return fallbackTheme
  }
  const style = getComputedStyle(document.documentElement)
  return {
    info: readCssVar(style, '--info', fallbackTheme.info),
    success: readCssVar(style, '--success', fallbackTheme.success),
    warn: readCssVar(style, '--warn', fallbackTheme.warn),
    peak: readCssVar(style, '--chart-peak', fallbackTheme.peak),
    muted: readCssVar(style, '--muted', fallbackTheme.muted),
    meta: readCssVar(style, '--meta', fallbackTheme.meta),
    border: readCssVar(style, '--border', fallbackTheme.border),
    surface: readCssVar(style, '--surface', fallbackTheme.surface),
    fg: readCssVar(style, '--fg', fallbackTheme.fg),
  }
}

export function useLedgerChartTheme(): LedgerChartTheme {
  const [theme, setTheme] = useState(() => readLedgerChartTheme())

  useEffect(() => {
    const refresh = (): void => {
      setTheme(readLedgerChartTheme())
    }
    refresh()
    const observer = new MutationObserver(refresh)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-content-theme'] })
    return () => {
      observer.disconnect()
    }
  }, [])

  return theme
}

export const trendSlicePalette = [
  '#ff8a4c',
  '#ff6b9d',
  '#5b9dff',
  '#5cd67a',
  '#a78bfa',
  '#4fd1c5',
  '#94a3b8',
] as const

export function trendSliceColor(index: number): string {
  return trendSlicePalette[index % trendSlicePalette.length] ?? trendSlicePalette[0]
}

export function compositionColor(theme: LedgerChartTheme, key: 'input' | 'output' | 'cache'): string {
  if (key === 'input') {
    return theme.info
  }
  if (key === 'output') {
    return theme.success
  }
  return theme.warn
}

function readCssVar(style: CSSStyleDeclaration, name: string, fallback: string): string {
  const value = style.getPropertyValue(name).trim()
  return value.length > 0 ? value : fallback
}