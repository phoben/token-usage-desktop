import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow, Menu, Tray, nativeImage, type NativeImage } from 'electron'
import type { ScanMode } from '../shared/contracts/scan-interval'
import {
  emptyTraySummary,
  nextWindowVisibility,
  shouldAcceptTrayClick,
  trayMenuLabels,
  trayScanMenu,
  trayTooltip,
  type TraySummary,
} from './tray-summary'

export function readStartupEnabled(userData: string): boolean {
  try {
    return readFileSync(path.join(userData, 'startup-enabled'), 'utf8').trim() === '1'
  } catch {
    return false
  }
}

export function writeStartupEnabled(userData: string, enabled: boolean): void {
  writeFileSync(path.join(userData, 'startup-enabled'), enabled ? '1' : '0', 'utf8')
}

export function applyStartupChoice(
  enabled: boolean,
  effects: {
    readonly write: (enabled: boolean) => void
    readonly register: (enabled: boolean) => void
  },
): boolean {
  effects.write(enabled)
  effects.register(enabled)
  return enabled
}

export function createAppLifecycle(options: {
  readonly icon: NativeImage
  readonly startupEnabled: boolean
  readonly registerStartup: (enabled: boolean) => void
  readonly stopCollection: () => void
  readonly openWindow: () => BrowserWindow
  readonly readScanMode: () => ScanMode
  readonly setScanMode: (mode: ScanMode) => void
  readonly onWindowClosing?: (window: BrowserWindow) => void
}): {
  open(): void
  quit(): void
  labels(): readonly string[]
  bind(window: BrowserWindow): void
  applySummary(summary: TraySummary): void
  rebuild(): void
} {
  if (options.startupEnabled) {
    options.registerStartup(true)
  }
  let quitting = false
  let summary = emptyTraySummary
  let lastToggleAt = 0
  let labels = trayMenuLabels(summary)
  const tray = new Tray(options.icon)
  tray.on('click', () => {
    toggle()
  })
  tray.on('double-click', () => {
    toggle()
  })
  rebuild()

  function open(): void {
    const existing = BrowserWindow.getAllWindows().find((window) => !window.isDestroyed())
    if (existing !== undefined) {
      if (existing.isMinimized()) {
        existing.restore()
      }
      existing.show()
      existing.focus()
      return
    }
    const window = options.openWindow()
    window.show()
    window.focus()
  }

  function toggle(): void {
    const now = Date.now()
    if (!shouldAcceptTrayClick(lastToggleAt, now)) {
      return
    }
    lastToggleAt = now
    const existing = BrowserWindow.getAllWindows().find((window) => !window.isDestroyed())
    if (existing !== undefined && nextWindowVisibility(existing.isVisible(), existing.isMinimized()) === 'hide') {
      existing.close()
      return
    }
    open()
  }

  function quit(): void {
    quitting = true
    options.stopCollection()
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) {
        window.close()
      }
    }
    app.quit()
  }

  function bind(window: BrowserWindow): void {
    window.on('close', (event) => {
      if (!quitting) {
        event.preventDefault()
        options.onWindowClosing?.(window)
        window.destroy()
      }
    })
  }

  function rebuild(): void {
    labels = trayMenuLabels(summary)
    const menu = Menu.buildFromTemplate([
      { id: 'open-window', label: labels[0], click: () => open() },
      { id: 'today-tokens', label: labels[1], enabled: false },
      { id: 'today-duration', label: labels[2], enabled: false },
      {
        id: 'scan-mode',
        label: labels[3],
        submenu: trayScanMenu.map((choice) => ({
          id: `scan-${choice.mode}`,
          label: choice.label,
          type: 'radio' as const,
          checked: options.readScanMode() === choice.mode,
          click: () => {
            options.setScanMode(choice.mode)
          },
        })),
      },
      { id: 'quit-app', label: labels[4], click: () => quit() },
    ])
    tray.setToolTip(trayTooltip(summary))
    tray.setContextMenu(menu)
  }

  return {
    open,
    quit,
    labels: () => labels,
    bind,
    applySummary(next) {
      summary = next
      rebuild()
    },
    rebuild,
  }
}

export function trayIcon(iconPath: string | undefined): NativeImage {
  if (iconPath !== undefined && existsSync(iconPath)) {
    const image = nativeImage.createFromPath(iconPath)
    if (!image.isEmpty()) {
      return image
    }
  }
  return nativeImage.createFromDataURL(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  )
}