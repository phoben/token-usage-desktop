import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import Database from 'better-sqlite3'
import { repositoryIdentity as codexRepositoryIdentity } from '../codex/identity'
import {
  antigravityRepositoryIdentity,
  antigravityWorkspaceEvidence,
  canonicalizeAntigravityRepository,
  decodeLocalFileUri,
} from './identity'
import { readAntigravityDbSnapshot, readAntigravityWorkspacePath } from './meta-db'

function encodeVarint(value: number | bigint): Uint8Array {
  let n = typeof value === 'bigint' ? value : BigInt(value)
  const out: number[] = []
  while (n >= 0x80n) {
    out.push(Number(n & 0x7fn) | 0x80)
    n >>= 7n
  }
  out.push(Number(n))
  return Uint8Array.from(out)
}

function encodeBytesField(fieldNumber: number, bytes: Uint8Array): Uint8Array {
  const tag = encodeVarint((fieldNumber << 3) | 2)
  const len = encodeVarint(bytes.length)
  return Buffer.concat([tag, len, bytes])
}

function encodeStringField(fieldNumber: number, value: string): Uint8Array {
  return encodeBytesField(fieldNumber, Buffer.from(value, 'utf8'))
}

function buildTrajectoryBlob(options: {
  readonly workspaceUri?: string
  readonly gitRootUri?: string
  readonly repoName?: string
  readonly repoUrl?: string
  readonly branch?: string
  readonly cwdUri?: string
}): Uint8Array {
  const repoParts: Uint8Array[] = []
  if (options.repoName !== undefined) {
    repoParts.push(encodeStringField(1, options.repoName))
  }
  if (options.repoUrl !== undefined) {
    repoParts.push(encodeStringField(2, options.repoUrl))
  }
  const wsParts: Uint8Array[] = []
  if (options.workspaceUri !== undefined) {
    wsParts.push(encodeStringField(1, options.workspaceUri))
  }
  if (options.gitRootUri !== undefined) {
    wsParts.push(encodeStringField(2, options.gitRootUri))
  }
  if (repoParts.length > 0) {
    wsParts.push(encodeBytesField(3, Buffer.concat(repoParts)))
  }
  if (options.branch !== undefined) {
    wsParts.push(encodeStringField(4, options.branch))
  }
  const rootParts: Uint8Array[] = []
  if (wsParts.length > 0) {
    rootParts.push(encodeBytesField(1, Buffer.concat(wsParts)))
  }
  if (options.cwdUri !== undefined) {
    rootParts.push(encodeStringField(7, options.cwdUri))
  }
  return Buffer.concat(rootParts)
}

test('scp, ssh, and https repository URLs match codex repositoryIdentity and strip credentials', () => {
  const scpUrl = 'git@example.invalid:sample/repo.git'
  const sshUrl = 'ssh://git@example.invalid/sample/repo.git'
  const httpsWithCreds = 'https://user:secret-token@example.invalid/sample/repo.git'
  const httpsPlain = 'https://example.invalid/sample/repo'

  const scpRepoId = antigravityRepositoryIdentity(scpUrl)
  const sshRepoId = antigravityRepositoryIdentity(sshUrl)
  assert.ok(scpRepoId !== null)
  assert.equal(scpRepoId, sshRepoId)
  assert.equal(scpRepoId, codexRepositoryIdentity(sshUrl))

  const httpsCredsRepoId = antigravityRepositoryIdentity(httpsWithCreds)
  const httpsPlainRepoId = antigravityRepositoryIdentity(httpsPlain)
  assert.ok(httpsCredsRepoId !== null)
  assert.equal(httpsCredsRepoId, httpsPlainRepoId)
  assert.equal(httpsCredsRepoId, codexRepositoryIdentity(httpsPlain))

  const canonicalHttps = canonicalizeAntigravityRepository(httpsWithCreds)
  assert.equal(canonicalHttps?.url, 'https://example.invalid/sample/repo')
  assert.equal(canonicalHttps?.url.includes('secret-token'), false)
  assert.equal(canonicalHttps?.owner, 'sample')
  assert.equal(canonicalHttps?.repo, 'repo')

  assert.equal(antigravityRepositoryIdentity('file:///D:/sample/main'), null)
})

test('percent-encoded CJK file URIs decode cleanly and companion WAL db reads safely', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'ledger-agy-identity-'))
  try {
    assert.equal(
      decodeLocalFileUri('file:///E:/demo/%E5%A2%9E%E5%8A%A0Antigravity%E7%9A%84%E6%94%AF%E6%8C%81'),
      'E:\\demo\\增加Antigravity的支持',
    )

    const dbPath = path.join(root, 'conversations', 'conv-1.db')
    const transcriptPath = path.join(root, 'brain', 'conv-1', '.system_generated', 'logs', 'transcript.jsonl')
    writeFileSync(path.join(root, 'dummy'), 'x', 'utf8')
    const db = new Database(path.join(root, 'wal-meta.db'))
    db.pragma('journal_mode = WAL')
    db.exec(
      'CREATE TABLE trajectory_metadata_blob (id TEXT PRIMARY KEY, data BLOB);' +
        'CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, metadata BLOB);',
    )
    const blob = buildTrajectoryBlob({
      workspaceUri: 'file:///E:/demo/%E6%B5%8B%E8%AF%95%E4%BB%93%E5%BA%93',
      gitRootUri: 'file:///E:/demo/%E6%B5%8B%E8%AF%95%E4%BB%93%E5%BA%93',
      repoName: 'sample/demo-repo',
      repoUrl: 'git@example.invalid:sample/demo-repo.git',
      branch: 'feat/antigravity',
    })
    db.prepare('INSERT INTO trajectory_metadata_blob (id, data) VALUES (?, ?)').run('main', blob)

    const snapshot = readAntigravityDbSnapshot(path.join(root, 'wal-meta.db'))
    db.close()

    assert.ok(snapshot !== null)
    const evidence = antigravityWorkspaceEvidence(snapshot.workspace)
    assert.ok(evidence !== null)
    assert.equal(evidence.label, 'E:\\demo\\测试仓库')
    assert.equal(evidence.repoId, antigravityRepositoryIdentity('ssh://git@example.invalid/sample/demo-repo.git'))
    assert.equal(evidence.profile?.name, 'sample/demo-repo')
    assert.equal(evidence.profile?.branch, 'feat/antigravity')
    assert.equal(evidence.profile?.remoteUrl, 'ssh://example.invalid/sample/demo-repo')

    // Missing and corrupt companion DBs degrade to null without throwing.
    assert.equal(readAntigravityDbSnapshot(dbPath), null)
    const corruptPath = path.join(root, 'corrupt.db')
    writeFileSync(corruptPath, 'not a sqlite file', 'utf8')
    assert.equal(readAntigravityDbSnapshot(corruptPath), null)
    assert.equal(readAntigravityWorkspacePath(transcriptPath), null)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('workspace without repository URL stays unassigned with directoryKey only', () => {
  const evidence = antigravityWorkspaceEvidence({
    workspaceUri: 'file:///D:/work/local-only',
    gitRootUri: null,
    repoUrl: null,
    branch: null,
    cwdUri: null,
  })
  assert.ok(evidence !== null)
  assert.equal(evidence.label, 'D:\\work\\local-only')
  assert.equal(evidence.repoId, null)
  assert.equal(evidence.profile, null)
  assert.equal(evidence.directoryKey.length, 64)

  assert.equal(
    antigravityWorkspaceEvidence({
      workspaceUri: null,
      gitRootUri: null,
      repoUrl: null,
      branch: null,
      cwdUri: null,
    }),
    null,
  )
})
