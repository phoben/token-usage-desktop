import { spawn } from 'node:child_process'
import { app } from 'electron'
import type { UpdateSnapshot } from '../../../shared/contracts/update-state'
import { createUpdateCoordinator } from './update-coordinator'
import { UPDATE_STABLE_MANIFEST_URL, readUpdaterPublicKey } from './update-config'
import { fetchUpdateBinary, fetchUpdateText } from './update-http'

export type UpdateHostOptions = {
  runInstallerAndQuit?: (installerPath: string) => void
}

export function createUpdateHost(options: UpdateHostOptions = {}): {
  snapshot(): UpdateSnapshot
  check(source: 'automatic' | 'manual'): Promise<void>
  install(): Promise<void>
  scheduleAutomaticChecks(): void
  onChanged(listener: (snapshot: UpdateSnapshot) => void): () => void
  dispose(): void
} {
  const listeners = new Set<(snapshot: UpdateSnapshot) => void>()
  const coordinator = createUpdateCoordinator({
    isPackaged: app.isPackaged,
    currentVersion: app.getVersion(),
    publicKey: readUpdaterPublicKey(),
    stableManifestUrl: UPDATE_STABLE_MANIFEST_URL,
    tempRoot: app.getPath('temp'),
    now: () => Date.now(),
    fetchText: fetchUpdateText,
    fetchBinary: fetchUpdateBinary,
    onChanged(snapshot) {
      for (const listener of listeners) {
        listener(snapshot)
      }
    },
    runInstallerAndQuit: options.runInstallerAndQuit ?? defaultRunInstallerAndQuit,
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

function defaultRunInstallerAndQuit(installerPath: string): void {
  if (process.platform !== 'win32') {
    throw new Error('更新安装仅支持 Windows')
  }
  const child = spawn(installerPath, ['/S', '--force-run'], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  })
  child.unref()
  app.quit()
}
