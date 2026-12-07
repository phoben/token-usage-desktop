import type { BrowserWindow } from 'electron'

export type WindowVisibilityTracker = {
  bind(window: BrowserWindow): void
  isUserVisible(): boolean
  onBecameVisible(listener: () => void): void
}

export function createWindowVisibilityTracker(): WindowVisibilityTracker {
  let userVisible = false
  const listeners = new Set<() => void>()

  function refresh(window: BrowserWindow): void {
    const next = !window.isDestroyed() && window.isVisible() && !window.isMinimized()
    const was = userVisible
    userVisible = next
    if (!was && next) {
      for (const listener of listeners) {
        listener()
      }
    }
  }

  return {
    bind(window) {
      const update = (): void => {
        if (window.isDestroyed()) {
          userVisible = false
          return
        }
        refresh(window)
      }
      window.on('show', update)
      window.on('hide', update)
      window.on('minimize', update)
      window.on('restore', update)
      window.on('closed', () => {
        userVisible = false
      })
      update()
    },
    isUserVisible() {
      return userVisible
    },
    onBecameVisible(listener) {
      listeners.add(listener)
    },
  }
}