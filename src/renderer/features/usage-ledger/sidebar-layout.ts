/** 展开时图标、标题和今日数值同一行；收到 72 像素时只留首字图标。 */
export const sidebarLayout = {
  collapsedWidth: 72,
  expandedMax: 320,
  defaultExpanded: 280,
  narrowWindow: 1080,
  /** 与 `.project-row` 容器查询一致：侧栏内容区（扣除左右 padding）低于此值时标题隐藏。 */
  titleHideAt: 112,
  panePaddingX: 16,
  /** 自图标栏拖宽时，需超过标题阈值再加这一段才展开，避免来回抖动。 */
  snapHysteresis: 12,
} as const

export type SidebarRelease =
  | { readonly kind: 'icon-only' }
  | { readonly kind: 'expanded'; readonly width: number }

export function titleHideSidebarWidth(): number {
  return sidebarLayout.titleHideAt + sidebarLayout.panePaddingX
}

export function expandFromIconThreshold(): number {
  return titleHideSidebarWidth() + sidebarLayout.snapHysteresis
}

export function resolveSidebarOnRelease(width: number, wasIconOnly: boolean): SidebarRelease {
  const clamped = clampSidebarWidth(width)
  const titleEdge = titleHideSidebarWidth()
  if (wasIconOnly) {
    if (clamped < expandFromIconThreshold()) {
      return { kind: 'icon-only' }
    }
    return { kind: 'expanded', width: clamped }
  }
  if (clamped < titleEdge) {
    return { kind: 'icon-only' }
  }
  return { kind: 'expanded', width: clamped }
}

const widthKey = 'ledger-sidebar-width'
const collapsedKey = 'ledger-sidebar-collapsed'

export function readExpandedSidebarWidth(): number {
  return clampSidebarWidth(readNumber(widthKey))
}

export function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(collapsedKey) === '1'
  } catch {
    return false
  }
}

export function clampSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) {
    return sidebarLayout.defaultExpanded
  }
  return Math.max(sidebarLayout.collapsedWidth, Math.min(sidebarLayout.expandedMax, Math.round(width)))
}

/** @deprecated 使用 clampSidebarWidth */
export function clampExpandedWidth(width: number): number {
  return clampSidebarWidth(width)
}

export function writeExpandedSidebarWidth(width: number): void {
  writeStorage(widthKey, String(clampSidebarWidth(width)))
}

export function writeSidebarCollapsed(collapsed: boolean): void {
  writeStorage(collapsedKey, collapsed ? '1' : '0')
}

export function projectInitial(name: string): string {
  const parts = name
    .trim()
    .split('/')
    .filter((part) => part.length > 0)
  const repository = parts[parts.length - 1] ?? ''
  const first = Array.from(repository)[0]
  if (first === undefined) {
    return '·'
  }
  return first.toUpperCase()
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
