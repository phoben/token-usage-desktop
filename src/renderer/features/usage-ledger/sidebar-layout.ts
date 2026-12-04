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

const markPalette = [
  'hsl(210 16% 38%)',
  'hsl(168 14% 36%)',
  'hsl(28 18% 40%)',
  'hsl(250 12% 40%)',
  'hsl(86 12% 36%)',
  'hsl(340 14% 40%)',
  'hsl(196 16% 36%)',
  'hsl(48 16% 38%)',
] as const

/** 按名称稳定分配低饱和底色，同一个项目每次打开颜色不变。 */
export function projectMarkColor(name: string): string {
  let hash = 2166136261
  for (const char of name) {
    hash ^= char.codePointAt(0) ?? 0
    hash = Math.imul(hash, 16777619)
  }
  const index = (hash >>> 0) % markPalette.length
  return markPalette[index] ?? 'hsl(210 16% 38%)'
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
