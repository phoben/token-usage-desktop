import assert from 'node:assert/strict'
import test from 'node:test'
import {
  RELEASE_COS_PREFIX,
  assertReleasePrefix,
  createStaticManifest,
  releaseBaseUrl,
} from './release-manifest.mjs'

test('release manifest uses the token-usage CDN base URL', async () => {
  assert.equal(releaseBaseUrl(), 'https://lsupdates.yugasoft.cn/token-usage/')
  assert.throws(() => {
    assertReleasePrefix('lingostack')
  }, /token-usage/)
  assert.equal(assertReleasePrefix(RELEASE_COS_PREFIX), undefined)
})

test('createStaticManifest rejects non-https or foreign hosts', async () => {
  await assert.rejects(
    () =>
      createStaticManifest({
        version: '1.0.0',
        artifact: 'Token Usage Setup 1.0.0.exe',
        signature: 'Token Usage Setup 1.0.0.exe.sig',
        baseUrl: 'https://evil.example/token-usage/',
      }),
    /token-usage CDN/,
  )
})