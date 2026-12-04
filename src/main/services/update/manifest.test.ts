import assert from 'node:assert/strict'
import test from 'node:test'
import { verifyUpdaterSignature } from './verify-signature'
import { parseUpdateManifest } from './manifest'

const fixturePublicKey = Buffer.from(
  'untrusted comment: minisign public key E7620F1842B4E81F\nRWQf6LRCGA9i53mlYecO4IzT51TGPpvWucNSCh1CBM0QTaLn73Y7GFO3',
  'utf8',
).toString('base64')
const fixtureSignature =
  'untrusted comment: signature from minisign secret key\nRWQf6LRCGA9i59SLOFxz6NxvASXDJeRtuZykwQepbDEGt87ig1BNpWaVWuNrm73YiIiJbq71Wi+dP9eKL8OC351vwIasSSbXxwA=\ntrusted comment: timestamp:1555779966\tfile:test\nQtKMXWyYcwdpZAlPF7tE2ENJkRd1ujvKjlj1m9RtHTBnZPa5WKU5uWRs5GoP5M/VqE81QFuMKI5k/SfNQUaOAA=='

const signature = 'sig-material'

function manifestFor(version: string, url?: string): string {
  return JSON.stringify({
    version,
    notes: '修了一处统计展示问题',
    pub_date: '2026-12-04T00:00:00.000Z',
    platforms: {
      'windows-x86_64': {
        url:
          url ??
          `https://lsupdates.yugasoft.cn/token-usage/releases/${version}/windows-x86_64/Token Usage Setup ${version}.exe`,
        signature,
      },
    },
  })
}

test('parseUpdateManifest accepts a higher stable version with an allowed URL', () => {
  const result = parseUpdateManifest(manifestFor('1.0.0'), '0.9.0')
  assert.ok(result)
  assert.equal(result.version, '1.0.0')
  assert.equal(result.platform.signature, signature)
})

test('parseUpdateManifest returns null when the version is not newer', () => {
  assert.equal(parseUpdateManifest(manifestFor('1.0.0'), '1.2.0'), null)
  assert.equal(parseUpdateManifest(manifestFor('1.0.0'), '1.0.0'), null)
})

test('parseUpdateManifest keeps signature material verifiable after JSON round trip', () => {
  const raw = JSON.stringify({
    version: '1.0.0',
    notes: 'note',
    pub_date: '2026-12-04T00:00:00.000Z',
    platforms: {
      'windows-x86_64': {
        url: 'https://lsupdates.yugasoft.cn/token-usage/releases/1.0.0/windows-x86_64/Token Usage Setup 1.0.0.exe',
        signature: fixtureSignature,
      },
    },
  })
  const result = parseUpdateManifest(raw, '0.9.0')
  assert.ok(result)
  verifyUpdaterSignature(fixturePublicKey, Buffer.from('test'), result.platform.signature)
})

test('parseUpdateManifest rejects prerelease, wrong host, http, and empty signature', () => {
  assert.throws(() => {
    parseUpdateManifest(manifestFor('1.0.0-beta.1'), '0.0.0')
  }, /invalid/)
  assert.throws(() => {
    parseUpdateManifest(
      manifestFor('1.0.0', 'http://lsupdates.yugasoft.cn/token-usage/releases/1.0.0/windows-x86_64/a.exe'),
      '0.0.0',
    )
  }, /not allowed/)
  assert.throws(() => {
    parseUpdateManifest(
      JSON.stringify({
        version: '1.0.0',
        platforms: {
          'windows-x86_64': {
            url: 'https://evil.example/token-usage/releases/1.0.0/windows-x86_64/a.exe',
            signature,
          },
        },
      }),
      '0.0.0',
    )
  }, /not allowed/)
  assert.throws(() => {
    parseUpdateManifest(
      JSON.stringify({
        version: '1.0.0',
        platforms: {
          'windows-x86_64': {
            url: 'https://lsupdates.yugasoft.cn/lingostack/releases/1.0.0/windows-x86_64/a.exe',
            signature,
          },
        },
      }),
      '0.0.0',
    )
  }, /not allowed/)
  assert.throws(() => {
    parseUpdateManifest(
      JSON.stringify({
        version: '1.0.0',
        platforms: { 'windows-x86_64': { url: 'https://lsupdates.yugasoft.cn/token-usage/releases/1.0.0/windows-x86_64/a.exe', signature: ' ' } },
      }),
      '0.0.0',
    )
  }, /incomplete/)
})