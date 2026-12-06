import assert from 'node:assert/strict'
import test from 'node:test'
import { proxyRulesFromUrl, readProxyEnv } from './update-proxy-rules'

test('proxyRulesFromUrl maps http proxy to electron rules', () => {
  assert.equal(proxyRulesFromUrl('http://127.0.0.1:7890'), 'http=127.0.0.1:7890;https=127.0.0.1:7890')
})

test('proxyRulesFromUrl maps socks5 proxy', () => {
  assert.equal(proxyRulesFromUrl('socks5://127.0.0.1:7891'), 'socks5=127.0.0.1:7891')
})

test('readProxyEnv prefers HTTPS_PROXY', () => {
  const original = process.env.HTTPS_PROXY
  process.env.HTTPS_PROXY = 'http://127.0.0.1:7890'
  try {
    assert.equal(readProxyEnv(), 'http=127.0.0.1:7890;https=127.0.0.1:7890')
  } finally {
    if (original === undefined) {
      delete process.env.HTTPS_PROXY
    } else {
      process.env.HTTPS_PROXY = original
    }
  }
})
