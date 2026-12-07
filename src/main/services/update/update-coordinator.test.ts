import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import type { UpdateSnapshot } from '../../../shared/contracts/update-state'
import { createUpdateCoordinator } from './update-coordinator'

const publicKey = Buffer.from(
  'untrusted comment: minisign public key E7620F1842B4E81F\nRWQf6LRCGA9i53mlYecO4IzT51TGPpvWucNSCh1CBM0QTaLn73Y7GFO3',
  'utf8',
).toString('base64')
const signature =
  'untrusted comment: signature from minisign secret key\nRWQf6LRCGA9i59SLOFxz6NxvASXDJeRtuZykwQepbDEGt87ig1BNpWaVWuNrm73YiIiJbq71Wi+dP9eKL8OC351vwIasSSbXxwA=\ntrusted comment: timestamp:1555779966\tfile:test\nQtKMXWyYcwdpZAlPF7tE2ENJkRd1ujvKjlj1m9RtHTBnZPa5WKU5uWRs5GoP5M/VqE81QFuMKI5k/SfNQUaOAA=='
const artifact = Buffer.from('test')

function manifest(version: string): string {
  return JSON.stringify({
    version,
    notes: 'note',
    pub_date: '2026-12-04T00:00:00.000Z',
    platforms: {
      'windows-x86_64': {
        url: `https://lsupdates.yugasoft.cn/token-usage/releases/${version}/windows-x86_64/Token Usage Setup ${version}.exe`,
        signature,
      },
    },
  })
}

function createHarness(options?: {
  fetchText?: (url: string) => Promise<string>
  fetchBinary?: (
    url: string,
    destination: string,
    onProgress: (downloadedBytes: number, contentLength: number | null) => void,
  ) => Promise<void>
}) {
  const changes: UpdateSnapshot[] = []
  let installLaunches = 0
  let text = manifest('1.0.0')
  let tick = 0
  const coordinator = createUpdateCoordinator({
    isPackaged: true,
    currentVersion: '0.9.0',
    publicKey,
    stableManifestUrl: 'https://lsupdates.yugasoft.cn/token-usage/channels/stable/latest.json',
    tempRoot: path.join(os.tmpdir(), 'token-usage-update-test'),
    now: () => {
      tick += 1
      return tick
    },
    onChanged(snapshot) {
      changes.push(snapshot)
    },
    runInstallerAndQuit() {
      installLaunches += 1
    },
    async fetchText() {
      if (options?.fetchText) {
        return options.fetchText('manifest')
      }
      return text
    },
    async fetchBinary(_url, destination, onProgress) {
      if (options?.fetchBinary) {
        await options.fetchBinary(_url, destination, onProgress)
        return
      }
      onProgress(artifact.length, artifact.length)
      await import('node:fs/promises').then((fs) => fs.writeFile(destination, artifact))
    },
  })
  return {
    coordinator,
    changes,
    get installLaunches() {
      return installLaunches
    },
    setText(value: string) {
      text = value
    },
    manifestText() {
      return text
    },
  }
}

test('automatic check failures stay silent', async () => {
  const harness = createHarness({
    async fetchText() {
      throw new Error('offline')
    },
  })
  await harness.coordinator.check('automatic')
  const last = harness.changes.at(-1)
  assert.equal(last?.status, 'idle')
  assert.equal(last?.error, null)
  assert.equal(last?.lastManualCheck, null)
})

test('manual check surfaces up to date and available states', async () => {
  const harness = createHarness()
  await harness.coordinator.check('manual')
  const last = harness.changes.at(-1)
  assert.equal(last?.status, 'available')
  assert.equal(last?.available?.version, '1.0.0')

  const upToDate = createHarness()
  upToDate.setText(manifest('0.9.0'))
  await upToDate.coordinator.check('manual')
  assert.equal(upToDate.changes.at(-1)?.lastManualCheck, 'upToDate')
})

test('install launches after a verified download', async () => {
  const harness = createHarness()
  await harness.coordinator.check('manual')
  await harness.coordinator.install()
  const last = harness.changes.at(-1)
  assert.equal(last?.error, null, `install ended in ${last?.status} ${last?.error}`)
  assert.equal(harness.installLaunches, 1)
})

test('install reports incomplete downloads as download errors', async () => {
  const short = createHarness({
    async fetchBinary(_url, destination, onProgress) {
      const contentLength = 1024
      onProgress(512, contentLength)
      await import('node:fs/promises').then((fs) => fs.writeFile(destination, Buffer.alloc(512)))
    },
  })
  await short.coordinator.check('manual')
  await short.coordinator.install()
  assert.equal(short.installLaunches, 0)
  assert.equal(short.changes.at(-1)?.error, 'download')
})

test('install rejects tampered downloads', async () => {
  const bad = createHarness({
    async fetchBinary(_url, destination, onProgress) {
      onProgress(8, 8)
      await import('node:fs/promises').then((fs) => fs.writeFile(destination, Buffer.from('tampered')))
    },
  })
  await bad.coordinator.check('manual')
  await bad.coordinator.install()
  assert.equal(bad.installLaunches, 0)
  assert.equal(bad.changes.at(-1)?.error, 'rejected')
})

test('disabled coordinator never checks', async () => {
  const changes: UpdateSnapshot[] = []
  const coordinator = createUpdateCoordinator({
    isPackaged: false,
    currentVersion: '0.9.0',
    publicKey,
    stableManifestUrl: 'https://lsupdates.yugasoft.cn/token-usage/channels/stable/latest.json',
    tempRoot: 'C:\\temp',
    now: () => 1,
    onChanged(snapshot) {
      changes.push(snapshot)
    },
    runInstallerAndQuit() {},
    async fetchText() {
      throw new Error('should not fetch')
    },
    async fetchBinary() {
      throw new Error('should not download')
    },
  })
  const snapshot = coordinator.snapshot()
  await coordinator.check('manual')
  assert.equal(snapshot.status, 'disabled')
  assert.equal(changes.length, 0)
})

test('manual check clears stale availability on network errors', async () => {
  const harness = createHarness({
    async fetchText() {
      throw new Error('offline')
    },
  })
  await harness.coordinator.check('manual')
  await harness.coordinator.check('manual')
  const last = harness.changes.at(-1)
  assert.equal(last?.status, 'error')
  assert.equal(last?.error, 'check')
  assert.equal(last?.available, null)
})
