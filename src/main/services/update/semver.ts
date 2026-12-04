const STABLE_SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/

export function isStableSemver(value: string): boolean {
  if (!STABLE_SEMVER.test(value) || value.includes('-')) {
    return false
  }
  return true
}

export function compareStableSemver(left: string, right: string): number {
  if (!isStableSemver(left) || !isStableSemver(right)) {
    throw new Error('version is not stable SemVer')
  }
  const leftParts = left.split('.').map((part) => Number(part))
  const rightParts = right.split('.').map((part) => Number(part))
  for (let index = 0; index < 3; index += 1) {
    const delta = leftParts[index]! - rightParts[index]!
    if (delta !== 0) {
      return delta < 0 ? -1 : 1
    }
  }
  return 0
}

export function isVersionNewer(candidate: string, current: string): boolean {
  return compareStableSemver(candidate, current) > 0
}