import { mkdir, readFile, rm, stat, unlink } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import path from 'node:path'
import type {
  UpdateAvailable,
  UpdateCheckSource,
  UpdateError,
  UpdateProgress,
  UpdateSnapshot,
  UpdateStatus,
} from '../../../shared/contracts/update-state'
import { parseUpdateManifest, type UpdateManifest } from './manifest'
import { isUpdaterEnabled } from './update-config'
import { verifyUpdaterSignature } from './verify-signature'

const CHECK_INTERVAL_MS = 30 * 60 * 1000

export type UpdateCoordinatorDeps = {
  readonly isPackaged: boolean
  readonly currentVersion: string
  readonly publicKey: string
  readonly stableManifestUrl: string
  readonly tempRoot: string
  fetchText(url: string): Promise<string>
  fetchBinary(
    url: string,
    destination: string,
    onProgress: (downloadedBytes: number, contentLength: number | null) => void,
  ): Promise<void>
  runInstallerAndQuit(installerPath: string): void
  now(): number
  onChanged(snapshot: UpdateSnapshot): void
}

type PendingInstall = {
  readonly manifest: UpdateManifest
  readonly installerPath: string
}

export function createUpdateCoordinator(deps: UpdateCoordinatorDeps) {
  let status: UpdateStatus = 'idle'
  let available: UpdateAvailable | null = null
  let cachedManifest: UpdateManifest | null = null
  let pendingInstall: PendingInstall | null = null
  let error: UpdateError | null = null
  let lastManualCheck: 'upToDate' | null = null
  let progress: UpdateProgress = { downloadedBytes: 0, contentLength: null }
  let inFlight: Promise<void> | null = null
  let timer: NodeJS.Timeout | null = null

  const enabled = isUpdaterEnabled(deps.isPackaged, deps.publicKey)

  const snapshot = (): UpdateSnapshot => ({
    enabled,
    currentVersion: deps.currentVersion,
    status: enabled ? status : 'disabled',
    available,
    progress,
    error,
    lastManualCheck,
  })

  const publish = (): void => {
    deps.onChanged(snapshot())
  }

  const resetProgress = (): void => {
    progress = { downloadedBytes: 0, contentLength: null }
  }

  const clearPendingFile = async (): Promise<void> => {
    const installerPath = pendingInstall?.installerPath
    pendingInstall = null
    if (installerPath !== undefined) {
      await rm(installerPath, { force: true }).catch(() => undefined)
    }
  }

  const setIdle = (): void => {
    status = 'idle'
    available = null
    cachedManifest = null
    error = null
    lastManualCheck = null
    resetProgress()
  }

  const scheduleAutomaticChecks = (): void => {
    if (!enabled || timer !== null) {
      return
    }
    void check('automatic')
    timer = setInterval(() => {
      if (available === null && status !== 'available' && status !== 'downloading' && status !== 'installing') {
        void check('automatic')
      }
    }, CHECK_INTERVAL_MS)
  }

  const check = async (source: UpdateCheckSource): Promise<void> => {
    if (!enabled) {
      return
    }
    if (inFlight !== null) {
      return inFlight
    }
    if (status === 'available' || status === 'downloading' || status === 'installing' || status === 'restarting') {
      return
    }

    const task = (async () => {
      status = 'checking'
      error = null
      lastManualCheck = null
      resetProgress()
      publish()
      try {
        const manifest = await discoverManifest()
        if (manifest === null) {
          setIdle()
          lastManualCheck = source === 'manual' ? 'upToDate' : null
          publish()
          return
        }
        cachedManifest = manifest
        available = {
          version: manifest.version,
          date: manifest.pubDate,
          notes: manifest.notes,
        }
        status = 'available'
        publish()
      } catch {
        await clearPendingFile()
        if (source === 'manual') {
          available = null
          cachedManifest = null
          status = 'error'
          error = 'check'
          publish()
          return
        }
        setIdle()
        publish()
      }
    })()
    inFlight = task
    try {
      await task
    } finally {
      if (inFlight === task) {
        inFlight = null
      }
    }
  }

  const discoverManifest = async (): Promise<UpdateManifest | null> => {
    const body = await deps.fetchText(deps.stableManifestUrl)
    return parseUpdateManifest(body, deps.currentVersion)
  }

  const install = async (): Promise<void> => {
    if (!enabled) {
      return
    }
    if (inFlight !== null) {
      return inFlight
    }
    if (available === null) {
      return
    }
    if (status !== 'available' && !(status === 'error' && error !== 'check')) {
      return
    }

    const task = (async () => {
      status = 'downloading'
      error = null
      resetProgress()
      publish()
      try {
        const manifest = pendingInstall?.manifest ?? cachedManifest ?? (await discoverManifest())
        if (manifest === null) {
          status = 'error'
          error = 'check'
          publish()
          return
        }
        const installerPath = await downloadInstaller(manifest)
        const expectedSize = progress.contentLength
        let artifact: Buffer
        try {
          artifact = await readVerifiedInstaller(installerPath, expectedSize)
        } catch {
          await unlink(installerPath).catch(() => undefined)
          pendingInstall = null
          status = 'error'
          error = 'download'
          publish()
          return
        }
        if (expectedSize !== null && artifact.length !== expectedSize) {
          await unlink(installerPath).catch(() => undefined)
          pendingInstall = null
          status = 'error'
          error = 'download'
          publish()
          return
        }
        try {
          verifyUpdaterSignature(deps.publicKey, artifact, manifest.platform.signature)
        } catch {
          await unlink(installerPath).catch(() => undefined)
          pendingInstall = null
          status = 'error'
          error = 'rejected'
          publish()
          return
        }
        pendingInstall = { manifest, installerPath }
        status = 'installing'
        publish()
        try {
          deps.runInstallerAndQuit(installerPath)
        } catch {
          status = 'error'
          error = 'install'
          publish()
          return
        }
        status = 'restarting'
        publish()
      } catch {
        status = 'error'
        error = 'download'
        publish()
      }
    })()
    inFlight = task
    try {
      await task
    } finally {
      if (inFlight === task) {
        inFlight = null
      }
    }
  }

  const downloadInstaller = async (manifest: UpdateManifest): Promise<string> => {
    await mkdir(deps.tempRoot, { recursive: true })
    const installerPath = path.join(deps.tempRoot, `token-usage-update-${manifest.version}-${deps.now()}.exe`)
    if (pendingInstall?.manifest.version === manifest.version && pendingInstall.installerPath.endsWith('.exe')) {
      return pendingInstall.installerPath
    }
    await deps.fetchBinary(manifest.platform.url, installerPath, (downloadedBytes, contentLength) => {
      progress = { downloadedBytes, contentLength }
      publish()
    })
    return installerPath
  }

  return {
    snapshot,
    scheduleAutomaticChecks,
    check,
    install,
    dispose() {
      if (timer !== null) {
        clearInterval(timer)
        timer = null
      }
    },
  }
}

async function readVerifiedInstaller(installerPath: string, expectedSize: number | null): Promise<Buffer> {
  let lastError: unknown
  const attempts = expectedSize !== null && expectedSize > 50_000_000 ? 30 : 12
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const info = await stat(installerPath)
      if (expectedSize !== null && info.size !== expectedSize) {
        await delay(250)
        continue
      }
      const artifact = await readFile(installerPath)
      if (expectedSize !== null && artifact.length !== expectedSize) {
        await delay(250)
        continue
      }
      return artifact
    } catch (error) {
      lastError = error
      await delay(200)
    }
  }
  throw lastError instanceof Error ? lastError : new Error('无法读取安装包')
}
