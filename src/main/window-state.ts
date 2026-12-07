import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { BrowserWindow } from 'electron'

export type PersistedWindowState = {
  readonly bounds: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  readonly projectFilter: string
  readonly startDay: string
  readonly endDay: string
  readonly expandedKeys: readonly string[]
}

const fileName = 'window-state.json'

export function readWindowState(userData: string): PersistedWindowState | null {
  const file = path.join(userData, fileName)
  if (!existsSync(file)) {
    return null
  }
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as unknown
    return parseWindowState(raw)
  } catch {
    return null
  }
}

export function writeWindowState(userData: string, state: PersistedWindowState): void {
  writeFileSync(path.join(userData, fileName), `${JSON.stringify(state)}\n`, 'utf8')
}

export function captureWindowBounds(window: BrowserWindow): PersistedWindowState['bounds'] {
  const [width, height] = window.getSize()
  const [x, y] = window.getPosition()
  return { x: x ?? 0, y: y ?? 0, width: width ?? 1480, height: height ?? 860 }
}

function parseWindowState(value: unknown): PersistedWindowState | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const record = value as Record<string, unknown>
  const bounds = record.bounds
  if (typeof bounds !== 'object' || bounds === null) {
    return null
  }
  const box = bounds as Record<string, unknown>
  if (
    typeof box.x !== 'number' ||
    typeof box.y !== 'number' ||
    typeof box.width !== 'number' ||
    typeof box.height !== 'number'
  ) {
    return null
  }
  if (typeof record.projectFilter !== 'string' || typeof record.startDay !== 'string' || typeof record.endDay !== 'string') {
    return null
  }
  if (!Array.isArray(record.expandedKeys) || !record.expandedKeys.every((item) => typeof item === 'string')) {
    return null
  }
  return {
    bounds: { x: box.x, y: box.y, width: box.width, height: box.height },
    projectFilter: record.projectFilter,
    startDay: record.startDay,
    endDay: record.endDay,
    expandedKeys: record.expandedKeys,
  }
}