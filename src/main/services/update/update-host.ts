import { spawn } from 'node:child_process'
import { app } from 'electron'
import type { UpdateSnapshot } from '../../../shared/contracts/update-state'
import { createDefaultUpdateCoordinator } from './update-coordinator'

export function createUpdateHost(): {
  snapshot(): UpdateSnapshot
  check(source: 'automatic' | 'manual'): Promise<void>
  install(): Promise<void>
  scheduleAutomaticChecks(): void
  onChanged(listener: (snapshot: UpdateSnapshot) => void): () => void
  dispose(): void
} {
  const listeners = new Set<(snapshot: UpdateSnapshot) => void>()
  const coordinator = createDefaultUpdateCoordinator({
    isPackaged: app.isPackaged,
    currentVersion: app.getVersion(),
    tempRoot: app.getPath('temp'),
    onChanged(snapshot) {
      for (const listener of listeners) {
        listener(snapshot)
      }
    },
    spawnInstaller(installerPath: string) {
      if (process.platform !== 'win32') {
        throw new Error('更新安装仅支持 Windows')
      }
      const child = spawn(installerPath, ['/S'], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      })
      child.unref()
    },
    quitApp() {
      app.quit()
    },
  })

  return {
    snapshot: () => coordinator.snapshot(),
    check: (source) => coordinator.check(source),
    install: () => coordinator.install(),
    scheduleAutomaticChecks: () => coordinator.scheduleAutomaticChecks(),
    onChanged(listener) {
      listeners.add(listener)
      listener(coordinator.snapshot())
      return () => {
        listeners.delete(listener)
      }
    },
    dispose() {
      coordinator.dispose()
      listeners.clear()
    },
  }
}