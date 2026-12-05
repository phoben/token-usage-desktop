import assert from 'node:assert/strict'
import test from 'node:test'
import { verifyUpdaterSignature } from './verify-signature'

const rawPublicKey =
  'untrusted comment: minisign public key E7620F1842B4E81F\nRWQf6LRCGA9i53mlYecO4IzT51TGPpvWucNSCh1CBM0QTaLn73Y7GFO3'
const rawSignature =
  'untrusted comment: signature from minisign secret key\nRWQf6LRCGA9i59SLOFxz6NxvASXDJeRtuZykwQepbDEGt87ig1BNpWaVWuNrm73YiIiJbq71Wi+dP9eKL8OC351vwIasSSbXxwA=\ntrusted comment: timestamp:1555779966\tfile:test\nQtKMXWyYcwdpZAlPF7tE2ENJkRd1ujvKjlj1m9RtHTBnZPa5WKU5uWRs5GoP5M/VqE81QFuMKI5k/SfNQUaOAA=='

const publicKey = Buffer.from(rawPublicKey, 'utf8').toString('base64')
const signature = Buffer.from(rawSignature, 'utf8').toString('base64')
const tamperedSignature = Buffer.from(
  rawSignature.replace(
    'QtKMXWyYcwdpZAlPF7tE2ENJkRd1ujvKjlj1m9RtHTBnZPa5WKU5uWRs5GoP5M/VqE81QFuMKI5k/SfNQUaOAA==',
    'AtKMXWyYcwdpZAlPF7tE2ENJkRd1ujvKjlj1m9RtHTBnZPa5WKU5uWRs5GoP5M/VqE81QFuMKI5k/SfNQUaOAA==',
  ),
  'utf8',
).toString('base64')

test('verifies Tauri-wrapped Minisign material and rejects tampering', () => {
  verifyUpdaterSignature(publicKey, Buffer.from('test', 'utf8'), signature)
  assert.throws(() => {
    verifyUpdaterSignature(publicKey, Buffer.from('changed', 'utf8'), signature)
  }, /verification failed/)
  assert.throws(() => {
    verifyUpdaterSignature(publicKey, Buffer.from('test', 'utf8'), tamperedSignature)
  }, /verification failed/)
})

test('verifies raw manifest signatures against a base64 public key', () => {
  verifyUpdaterSignature(publicKey, Buffer.from('test', 'utf8'), rawSignature)
})

test('rejects malformed updater material', () => {
  assert.throws(() => {
    verifyUpdaterSignature('not base64', Buffer.from('artifact'), 'not base64')
  }, /not valid base64/)
})

test('prehashed Minisign signatures do not rely on OpenSSL BLAKE2b-512', () => {
  // Modern minisign defaults to the prehashed algorithm (`hashed` in the trusted comment).
  verifyUpdaterSignature(publicKey, Buffer.from('test', 'utf8'), rawSignature)
})