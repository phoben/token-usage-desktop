import { useState, useSyncExternalStore } from 'react'
import {
  clampExpandedWidth,
  readExpandedSidebarWidth,
  readSidebarCollapsed,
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
  const collapsed = narrowWindow || (dragWidth === null && userCollapsed)

  function dragTo(pointerX: number): void {
    if (narrowWindow) {
      return
    }
    const next = Math.max(sidebarLayout.collapsedWidth, Math.min(sidebarLayout.expandedMax, Math.round(pointerX)))
    setDragWidth(next)
  }

  function finishDrag(): void {
    if (dragWidth === null) {
      return
    }
    if (dragWidth < sidebarLayout.expandedMin) {
      setUserCollapsed(true)
      writeSidebarCollapsed(true)
    } else {
      const next = clampExpandedWidth(dragWidth)
      setUserCollapsed(false)
      setExpandedWidth(next)
      writeSidebarCollapsed(false)
      writeExpandedSidebarWidth(next)
    }
    setDragWidth(null)
  }

  function nudge(delta: number): void {
    if (narrowWindow) {
      return
    }
    if (userCollapsed) {
      if (delta > 0) {
        setUserCollapsed(false)
        writeSidebarCollapsed(false)
      }
      return
    }
    if (expandedWidth + delta < sidebarLayout.expandedMin) {
      setUserCollapsed(true)
      writeSidebarCollapsed(true)
      return
    }
    const next = clampExpandedWidth(expandedWidth + delta)
    setExpandedWidth(next)
    writeExpandedSidebarWidth(next)
  }

  return {
    width: narrowWindow ? sidebarLayout.collapsedWidth : (dragWidth ?? (userCollapsed ? sidebarLayout.collapsedWidth : expandedWidth)),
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
