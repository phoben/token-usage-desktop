import { createWriteStream } from 'node:fs'
import { mkdir, readFile, rm, unlink } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import type {
  UpdateAvailable,
  UpdateCheckSource,
  UpdateError,
  UpdateProgress,
  UpdateSnapshot,
  UpdateStatus,
} from '../../../shared/contracts/update-state'
import { parseUpdateManifest, type UpdateManifest } from './manifest'
import { UPDATE_STABLE_MANIFEST_URL, isUpdaterEnabled, readUpdaterPublicKey } from './update-config'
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
        const artifact = await readVerifiedInstaller(installerPath)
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

async function readVerifiedInstaller(installerPath: string): Promise<Buffer> {
  let lastError: unknown
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await readFile(installerPath)
    } catch (error) {
      lastError = error
      await delay(200)
    }
  }
  throw lastError instanceof Error ? lastError : new Error('无法读取安装包')
}

export function createDefaultUpdateCoordinator(options: {
  isPackaged: boolean
  currentVersion: string
  tempRoot: string
  onChanged(snapshot: UpdateSnapshot): void
  runInstallerAndQuit(installerPath: string): void
}) {
  return createUpdateCoordinator({
    isPackaged: options.isPackaged,
    currentVersion: options.currentVersion,
    publicKey: readUpdaterPublicKey(),
    stableManifestUrl: UPDATE_STABLE_MANIFEST_URL,
    tempRoot: options.tempRoot,
    now: () => Date.now(),
    onChanged: options.onChanged,
    runInstallerAndQuit: options.runInstallerAndQuit,
    async fetchText(url: string): Promise<string> {
      const response = await fetch(url, { redirect: 'error' })
      if (!response.ok) {
        throw new Error('update manifest fetch failed')
      }
      return response.text()
    },
    async fetchBinary(url, destination, onProgress): Promise<void> {
      const response = await fetch(url, { redirect: 'error' })
      if (!response.ok || response.body === null) {
        throw new Error('update download failed')
      }
      const contentLengthHeader = response.headers.get('content-length')
      const contentLength = contentLengthHeader === null ? null : Number(contentLengthHeader)
      let downloadedBytes = 0
      const reader = Readable.fromWeb(response.body as never)
      reader.on('data', (chunk: Buffer) => {
        downloadedBytes += chunk.length
        onProgress(downloadedBytes, Number.isFinite(contentLength) ? contentLength : null)
      })
      await mkdir(path.dirname(destination), { recursive: true })
      await pipeline(reader, createWriteStream(destination))
      onProgress(downloadedBytes, Number.isFinite(contentLength) ? contentLength : null)
    },
  })
}