import { useState, useSyncExternalStore } from 'react'
import {
  clampSidebarWidth,
  readExpandedSidebarWidth,
  readSidebarCollapsed,
  resolveSidebarOnRelease,
  sidebarLayout,
  writeExpandedSidebarWidth,
  writeSidebarCollapsed,
} from './sidebar-layout'

const narrowQuery = `(max-width: ${sidebarLayout.narrowWindow - 1}px)`

export type SidebarFrame = {
  width: number
  collapsed: boolean
  narrowWindow: boolean
  dragTo: (pointerX: number) => void
  finishDrag: () => void
  nudge: (delta: number) => void
}

export function useSidebarFrame(): SidebarFrame {
  const narrowWindow = useMediaQuery(narrowQuery)
  const [expandedWidth, setExpandedWidth] = useState(readExpandedSidebarWidth)
  const [userCollapsed, setUserCollapsed] = useState(readSidebarCollapsed)
  const [dragWidth, setDragWidth] = useState<number | null>(null)

  const width = narrowWindow
    ? sidebarLayout.collapsedWidth
    : (dragWidth ?? (userCollapsed ? sidebarLayout.collapsedWidth : expandedWidth))
  const collapsed =
    narrowWindow || (dragWidth === null && userCollapsed && width === sidebarLayout.collapsedWidth)

  function applyRelease(nextWidth: number, wasIconOnly: boolean): void {
    const released = resolveSidebarOnRelease(nextWidth, wasIconOnly)
    if (released.kind === 'icon-only') {
      setUserCollapsed(true)
      writeSidebarCollapsed(true)
      return
    }
    setUserCollapsed(false)
    setExpandedWidth(released.width)
    writeSidebarCollapsed(false)
    writeExpandedSidebarWidth(released.width)
  }

  function dragTo(pointerX: number): void {
    if (narrowWindow) {
      return
    }
    setDragWidth(clampSidebarWidth(pointerX))
  }

  function finishDrag(): void {
    if (dragWidth === null) {
      return
    }
    applyRelease(dragWidth, userCollapsed)
    setDragWidth(null)
  }

  function nudge(delta: number): void {
    if (narrowWindow) {
      return
    }
    const current = userCollapsed ? sidebarLayout.collapsedWidth : expandedWidth
    applyRelease(current + delta, userCollapsed)
  }

  return {
    width,
    collapsed,
    narrowWindow,
    dragTo,
    finishDrag,
    nudge,
  }
}

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(subscribeMedia(query), () => window.matchMedia(query).matches, () => false)
}

function subscribeMedia(query: string): (onStoreChange: () => void) => () => void {
  return (onStoreChange) => {
    const media = window.matchMedia(query)
    media.addEventListener('change', onStoreChange)
    return () => {
      media.removeEventListener('change', onStoreChange)
    }
  }
}
