export function normalizeToolIconKey(iconKey: string | null | undefined): string | null {
  if (iconKey === null || iconKey === undefined || iconKey.length === 0) {
    return null
  }
  return iconKey
}
