import { isStableSemver, isVersionNewer } from './semver'
import { UPDATE_CDN_HOST, UPDATE_COS_PREFIX, UPDATE_PLATFORM, releaseArtifactBaseUrl } from './update-config'

export type UpdateManifestPlatform = {
  readonly url: string
  readonly signature: string
}

export type UpdateManifest = {
  readonly version: string
  readonly notes: string
  readonly pubDate: string | null
  readonly platform: UpdateManifestPlatform
}

export function parseUpdateManifest(raw: string, currentVersion: string): UpdateManifest | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('update manifest is not valid JSON')
  }
  if (parsed === null || typeof parsed !== 'object') {
    throw new Error('update manifest is not an object')
  }
  const record = parsed as Record<string, unknown>
  const version = record.version
  if (typeof version !== 'string' || !isStableSemver(version)) {
    throw new Error('update manifest version is invalid')
  }
  if (!isVersionNewer(version, currentVersion)) {
    return null
  }

  const platforms = record.platforms
  if (platforms === null || typeof platforms !== 'object') {
    throw new Error('update manifest platforms are missing')
  }
  const platform = (platforms as Record<string, unknown>)[UPDATE_PLATFORM]
  if (platform === null || typeof platform !== 'object') {
    throw new Error('update manifest platform is missing')
  }
  const platformRecord = platform as Record<string, unknown>
  const url = platformRecord.url
  const signature = platformRecord.signature
  if (typeof url !== 'string' || typeof signature !== 'string' || signature.trim().length === 0) {
    throw new Error('update manifest platform is incomplete')
  }
  validateArtifactUrl(url, version)

  const notes = typeof record.notes === 'string' ? record.notes : ''
  const pubDate = typeof record.pub_date === 'string' ? record.pub_date : null
  return {
    version,
    notes,
    pubDate,
    platform: {
      url,
      signature: signature.trim(),
    },
  }
}

export function validateArtifactUrl(url: string, version: string): void {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('update artifact URL is invalid')
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== UPDATE_CDN_HOST) {
    throw new Error('update artifact URL host is not allowed')
  }
  const expectedPrefix = releaseArtifactBaseUrl(version)
  if (!url.startsWith(expectedPrefix)) {
    throw new Error('update artifact URL path is not allowed')
  }
  const fileName = url.slice(expectedPrefix.length)
  if (fileName.length === 0 || fileName.includes('/') || !fileName.endsWith('.exe')) {
    throw new Error('update artifact URL file name is invalid')
  }
  if (!url.includes(`/${UPDATE_COS_PREFIX}/releases/${version}/${UPDATE_PLATFORM}/`)) {
    throw new Error('update artifact URL prefix is not allowed')
  }
}