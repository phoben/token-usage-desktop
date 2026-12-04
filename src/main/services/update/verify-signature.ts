import { createHash, createPublicKey, timingSafeEqual, verify } from 'node:crypto'

const TRUSTED_COMMENT_PREFIX = 'trusted comment: '
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex')

function decodeBase64(value: string, label: string): Buffer {
  const encoded = value.trim()
  if (encoded.length === 0 || encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw new Error(`${label} is not valid base64`)
  }
  const decoded = Buffer.from(encoded, 'base64')
  if (decoded.toString('base64') !== encoded) {
    throw new Error(`${label} is not valid base64`)
  }
  return decoded
}

function decodeUtf8(value: Buffer, label: string): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(value)
  } catch {
    throw new Error(`${label} is not valid UTF-8`)
  }
}

type SignatureAlgorithm = 'legacy' | 'prehashed'

function readSignatureAlgorithm(bytes: Buffer, label: string): SignatureAlgorithm {
  const algorithm = bytes.subarray(0, 2).toString('ascii')
  if (algorithm === 'ED') {
    return 'prehashed'
  }
  if (algorithm === 'Ed') {
    return 'legacy'
  }
  throw new Error(`${label} uses unsupported Minisign algorithm`)
}

function signatureLines(signatureText: string): string[] {
  const lines = signatureText.replace(/\r\n/g, '\n').split('\n')
  while (lines.at(-1) === '') {
    lines.pop()
  }
  if (lines.length !== 4) {
    throw new Error(`signature must decode to exactly four Minisign lines; found ${lines.length}`)
  }
  return lines
}

function publicKeyLines(publicKeyText: string): string[] {
  const lines = publicKeyText.replace(/\r\n/g, '\n').split('\n')
  while (lines.at(-1) === '') {
    lines.pop()
  }
  if (lines.length !== 2) {
    throw new Error(`public key must decode to exactly two Minisign lines; found ${lines.length}`)
  }
  return lines
}

function rawEd25519PublicKey(raw32: Buffer): ReturnType<typeof createPublicKey> {
  return createPublicKey({
    key: Buffer.concat([ED25519_SPKI_PREFIX, raw32]),
    format: 'der',
    type: 'spki',
  })
}

function verifyEd25519(message: Buffer, signature: Buffer, publicKey: ReturnType<typeof createPublicKey>): void {
  if (!verify(null, message, publicKey, signature)) {
    throw new Error('updater signature verification failed')
  }
}

function prehash(message: Buffer, publicKeyBytes: Buffer): Buffer {
  return createHash('blake2b512', { key: publicKeyBytes } as unknown as import('node:crypto').HashOptions)
    .update(message)
    .digest()
}

function parsePublicKeyRecord(line: string): {
  readonly keyId: Buffer
  readonly rawPublicKey: Buffer
  readonly publicKey: ReturnType<typeof createPublicKey>
  readonly algorithm: SignatureAlgorithm
} {
  const keyRecord = decodeBase64(line, 'Minisign public key record')
  if (keyRecord.length !== 42) {
    throw new Error(`Minisign public key record must be 42 bytes; found ${keyRecord.length}`)
  }
  const algorithm = readSignatureAlgorithm(keyRecord, 'Minisign public key')
  const keyId = keyRecord.subarray(2, 10)
  const rawPublicKey = keyRecord.subarray(10)
  return {
    keyId,
    rawPublicKey,
    publicKey: rawEd25519PublicKey(rawPublicKey),
    algorithm,
  }
}

function parseSignatureRecord(line: string): {
  readonly record: Buffer
  readonly keyId: Buffer
  readonly signature: Buffer
  readonly algorithm: SignatureAlgorithm
} {
  const record = decodeBase64(line, 'Minisign signature record')
  if (record.length !== 74) {
    throw new Error(`Minisign signature record must be 74 bytes; found ${record.length}`)
  }
  const algorithm = readSignatureAlgorithm(record, 'Minisign signature')
  return {
    record,
    keyId: record.subarray(2, 10),
    signature: record.subarray(10),
    algorithm,
  }
}

function normalizeMinisignText(value: string, label: string): string {
  const trimmed = value.trim()
  if (trimmed.startsWith('untrusted comment:')) {
    return trimmed
  }
  return decodeUtf8(decodeBase64(trimmed, label), label)
}

export function verifyUpdaterSignature(encodedPublicKey: string, artifact: Buffer, signatureMaterial: string): void {
  const publicKeyText = normalizeMinisignText(encodedPublicKey, 'updater public key')
  const signatureText = normalizeMinisignText(signatureMaterial, 'updater signature')

  const publicKey = parsePublicKeyRecord(publicKeyLines(publicKeyText)[1]!)
  const [, signatureRecordLine, trustedCommentLine, globalSignatureLine] = signatureLines(signatureText)
  if (signatureRecordLine === undefined || trustedCommentLine === undefined || globalSignatureLine === undefined) {
    throw new Error('updater signature material is incomplete')
  }
  if (!trustedCommentLine.startsWith(TRUSTED_COMMENT_PREFIX)) {
    throw new Error('updater signature has no trusted comment')
  }

  const signatureRecord = parseSignatureRecord(signatureRecordLine)
  if (!timingSafeEqual(publicKey.keyId, signatureRecord.keyId)) {
    throw new Error('updater signature verification failed')
  }
  if (publicKey.algorithm !== signatureRecord.algorithm) {
    throw new Error('updater signature verification failed')
  }

  const payload =
    signatureRecord.algorithm === 'prehashed'
      ? prehash(artifact, publicKey.rawPublicKey)
      : artifact
  verifyEd25519(payload, signatureRecord.signature, publicKey.publicKey)

  const trustedComment = trustedCommentLine.slice(TRUSTED_COMMENT_PREFIX.length)
  const globalSignature = decodeBase64(globalSignatureLine, 'Minisign global signature')
  if (globalSignature.length !== 64) {
    throw new Error(`Minisign global signature must be 64 bytes; found ${globalSignature.length}`)
  }
  const trustedPayload = Buffer.concat([signatureRecord.signature, Buffer.from(trustedComment, 'utf8')])
  const trustedMessage =
    signatureRecord.algorithm === 'prehashed' ? prehash(trustedPayload, publicKey.rawPublicKey) : trustedPayload
  verifyEd25519(trustedMessage, globalSignature, publicKey.publicKey)
}