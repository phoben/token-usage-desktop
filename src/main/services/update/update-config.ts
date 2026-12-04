export const UPDATE_CDN_HOST = 'lsupdates.yugasoft.cn'
export const UPDATE_COS_PREFIX = 'token-usage'
export const UPDATE_PLATFORM = 'windows-x86_64'
export const UPDATE_STABLE_MANIFEST_URL = `https://${UPDATE_CDN_HOST}/${UPDATE_COS_PREFIX}/channels/stable/latest.json`

declare const __TOKEN_USAGE_UPDATER_PUBLIC_KEY__: string | undefined

export function readUpdaterPublicKey(): string {
  if (typeof __TOKEN_USAGE_UPDATER_PUBLIC_KEY__ === 'string') {
    return __TOKEN_USAGE_UPDATER_PUBLIC_KEY__.trim()
  }
  return ''
}

export function releaseArtifactBaseUrl(version: string): string {
  return `https://${UPDATE_CDN_HOST}/${UPDATE_COS_PREFIX}/releases/${version}/${UPDATE_PLATFORM}/`
}

export function isUpdaterEnabled(isPackaged: boolean, publicKey: string): boolean {
  return isPackaged && publicKey.length > 0
}