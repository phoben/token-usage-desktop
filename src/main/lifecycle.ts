import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow, Menu, Tray, nativeImage, type NativeImage } from 'electron'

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
}): { open(): void; quit(): void; labels(): readonly string[]; bind(window: BrowserWindow): void } {
  if (options.startupEnabled) {
    options.registerStartup(true)
  }
  let quitting = false
  const tray = new Tray(options.icon)
  tray.setToolTip('用量账本')
  const menu = Menu.buildFromTemplate([
    { id: 'open-window', label: '打开', click: () => open() },
    { id: 'quit-app', label: '退出', click: () => quit() },
  ])
  tray.setContextMenu(menu)

  function open(): void {
    const existing = BrowserWindow.getAllWindows().find((window) => !window.isDestroyed())
    const window = existing ?? options.openWindow()
    window.show()
    window.focus()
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
        window.hide()
      }
    })
  }

  return {
    open,
    quit,
    labels: () => menu.items.map((item) => item.label),
    bind,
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
