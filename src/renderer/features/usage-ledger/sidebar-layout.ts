/** 展开时图标、标题和今日数值同一行；收到 72 像素时只留首字图标。 */
export const sidebarLayout = {
  collapsedWidth: 72,
  expandedMin: 252,
  expandedMax: 320,
  defaultExpanded: 280,
  narrowWindow: 1080,
} as const

const widthKey = 'ledger-sidebar-width'
const collapsedKey = 'ledger-sidebar-collapsed'

export function readExpandedSidebarWidth(): number {
  return clampExpandedWidth(readNumber(widthKey))
}

export function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(collapsedKey) === '1'
  } catch {
    return false
  }
}

export function clampExpandedWidth(width: number): number {
  if (!Number.isFinite(width)) {
    return sidebarLayout.defaultExpanded
  }
  return Math.max(sidebarLayout.expandedMin, Math.min(sidebarLayout.expandedMax, Math.round(width)))
}

export function writeExpandedSidebarWidth(width: number): void {
  writeStorage(widthKey, String(clampExpandedWidth(width)))
}

export function writeSidebarCollapsed(collapsed: boolean): void {
  writeStorage(collapsedKey, collapsed ? '1' : '0')
}

export function projectInitial(name: string): string {
  const first = Array.from(name.trim())[0]
  return first ?? '·'
}

function readNumber(key: string): number {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null || raw.trim().length === 0) {
      return Number.NaN
    }
    return Number(raw)
  } catch {
    return Number.NaN
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // 宽度偏好写不进本地存储时，本次会话仍保留内存中的布局。
  }
}
