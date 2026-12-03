import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, Menu } from 'electron'
import './env-setup'
import { registerWindowIpc } from './ipc/window'

const mainDir = path.dirname(fileURLToPath(import.meta.url))
const appUserModelId = 'local.token-usage.desktop'

if (process.platform === 'win32') {
  app.setAppUserModelId(appUserModelId)
}

function windowIconPath(): string | undefined {
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(app.getAppPath(), 'resources', 'icon.ico')
  return existsSync(iconPath) ? iconPath : undefined
}

function createWindow(): void {
  const iconPath = windowIconPath()
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 880,
    minHeight: 650,
    show: false,
    frame: false,
    thickFrame: true,
    backgroundColor: '#07080a',
    autoHideMenuBar: true,
    ...(iconPath === undefined ? {} : { icon: iconPath }),
    webPreferences: {
      preload: path.join(mainDir, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  window.once('ready-to-show', () => {
    window.show()
  })

  const devServerUrl = process.env.VITE_DEV_SERVER_URL
  if (devServerUrl !== undefined && devServerUrl.length > 0) {
    void window.loadURL(devServerUrl)
    return
  }

  void window.loadFile(path.join(mainDir, '../renderer/index.html'))
}

void app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  registerWindowIpc()
  createWindow()
})

app.on('window-all-closed', () => {
  app.quit()
})
