export function unassignedWorkspaceKey(parts: {
  readonly workspacePath: string | null
  readonly workspaceName: string | null
  readonly fallbackId: string
}): string {
  const path = present(parts.workspacePath)
  if (path !== null) {
    return `path:${path}`
  }
  const name = present(parts.workspaceName)
  if (name !== null) {
    return `name:${name}`
  }
  return `event:${parts.fallbackId}`
}

export function countUnassignedWorkspaces(
  items: readonly {
    readonly workspacePath: string | null
    readonly workspaceName: string | null
    readonly fallbackId: string
  }[],
): number {
  const keys = new Set<string>()
  for (const item of items) {
    keys.add(
      unassignedWorkspaceKey({
        workspacePath: item.workspacePath,
        workspaceName: item.workspaceName,
        fallbackId: item.fallbackId,
      }),
    )
  }
  return keys.size
}

function present(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length === 0 ? null : trimmed
}