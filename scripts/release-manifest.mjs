import { readFile, stat, writeFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'

export const RELEASE_CDN_HOST = 'lsupdates.yugasoft.cn'
export const RELEASE_COS_PREFIX = 'token-usage'
export const RELEASE_PLATFORM = 'windows-x86_64'

const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/

function required(options, name) {
  const value = options.get(name)
  if (!value) {
    throw new Error(`missing required --${name}`)
  }
  return value
}

export function parseOptions(args) {
  const options = new Map()
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index]
    const value = args[index + 1]
    if (!key?.startsWith('--') || !value) {
      throw new Error('options must be --name value pairs')
    }
    options.set(key.slice(2), value)
  }
  return options
}

export function assertReleasePrefix(prefix) {
  if (prefix !== RELEASE_COS_PREFIX) {
    throw new Error(`COS prefix must be ${RELEASE_COS_PREFIX}`)
  }
}

export function releaseBaseUrl() {
  return `https://${RELEASE_CDN_HOST}/${RELEASE_COS_PREFIX}/`
}

export async function createStaticManifest({
  version,
  artifact,
  signature,
  baseUrl,
  notes = '',
  publishedAt,
}) {
  if (!SEMVER.test(version) || version.includes('-')) {
    throw new Error('stable update version must be a release SemVer without a prerelease suffix')
  }
  const artifactPath = resolve(artifact)
  const signaturePath = resolve(signature)
  const root = new URL(baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`)
  if (root.protocol !== 'https:' || root.hostname !== RELEASE_CDN_HOST || !root.pathname.startsWith(`/${RELEASE_COS_PREFIX}/`)) {
    throw new Error('update artifacts must use the token-usage CDN base URL')
  }
  if (!artifactPath.endsWith('.exe') || !signaturePath.endsWith('.exe.sig')) {
    throw new Error('expected a Windows NSIS .exe and matching .exe.sig signature')
  }
  await Promise.all([stat(artifactPath), stat(signaturePath)])
  const signatureText = (await readFile(signaturePath, 'utf8')).trim()
  if (!signatureText) {
    throw new Error('signature file is empty')
  }
  const releasePath = `releases/${version}/${RELEASE_PLATFORM}/${basename(artifactPath)}`
  return {
    version,
    notes,
    pub_date: publishedAt ?? new Date().toISOString(),
    platforms: {
      [RELEASE_PLATFORM]: {
        url: new URL(releasePath, root).toString(),
        signature: signatureText,
      },
    },
  }
}

export async function assertRepositoryVersion(version) {
  if (!SEMVER.test(version)) {
    throw new Error('tag version is not valid SemVer')
  }
  const packageJson = JSON.parse(await readFile('package.json', 'utf8'))
  if (packageJson.version !== version) {
    throw new Error(`package.json version must equal ${version}`)
  }
}

if (process.argv[1]?.endsWith('release-manifest.mjs')) {
  const [command, ...args] = process.argv.slice(2)
  const options = parseOptions(args)
  if (command === 'assert-version') {
    await assertRepositoryVersion(required(options, 'version'))
  } else if (command === 'create') {
    const notesFile = options.get('notes-file')
    const manifest = await createStaticManifest({
      version: required(options, 'version'),
      artifact: required(options, 'artifact'),
      signature: required(options, 'signature'),
      baseUrl: required(options, 'base-url'),
      notes: notesFile ? await readFile(notesFile, 'utf8') : (options.get('notes') ?? ''),
      publishedAt: options.get('published-at'),
    })
    await writeFile(required(options, 'output'), `${JSON.stringify(manifest, null, 2)}\n`)
  } else {
    throw new Error('usage: release-manifest.mjs <assert-version|create> [--name value]')
  }
}