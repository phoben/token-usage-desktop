/** 打包进程默认用正式用户数据目录。只有显式传入隔离目录时才改道。 */
export function resolveUserDataPath(packaged: boolean, current: string, override: string | undefined): string {
  const trimmed = override?.trim() ?? ''
  if (trimmed.length > 0) {
    return trimmed
  }
  if (!packaged) {
    return `${current}-dev`
  }
  return current
}
