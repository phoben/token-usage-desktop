export type RepositoryProfile = {
  readonly name: string
  readonly remoteUrl: string
  readonly owner: string | null
  readonly authorName: string | null
  readonly authorEmail: string | null
  readonly branch: string | null
}

export type WorkspaceEvidence = {
  readonly directoryKey: string
  readonly label: string
  readonly repoId: string | null
  readonly profile?: RepositoryProfile | null
}

export type DirectorySource = {
  readonly directoryKey: string
  readonly label: string
}

export type MergedProject = {
  readonly projectId: string
  readonly name: string
  readonly directories: readonly DirectorySource[]
  readonly ids: readonly string[]
}

export type MemoryRule = {
  readonly repoId: string
  readonly projectId: string
}

export function mergeByRepository(
  items: readonly { readonly id: string; readonly evidence: WorkspaceEvidence }[],
): { readonly projects: readonly MergedProject[]; readonly unassignedIds: readonly string[] } {
  const groups = new Map<string, { ids: string[]; directories: DirectorySource[] }>()
  const unassignedIds: string[] = []
  for (const item of items) {
    const repoId = item.evidence.repoId
    if (repoId === null || repoId.length === 0) {
      unassignedIds.push(item.id)
      continue
    }
    const group = groups.get(repoId) ?? { ids: [], directories: [] }
    group.ids.push(item.id)
    if (!group.directories.some((directory) => directory.directoryKey === item.evidence.directoryKey)) {
      group.directories.push({ directoryKey: item.evidence.directoryKey, label: item.evidence.label })
    }
    groups.set(repoId, group)
  }
  return {
    projects: [...groups.entries()]
      .map(([repoId, group]) => ({
        projectId: `repo:${repoId}`,
        name: repoId,
        directories: group.directories,
        ids: group.ids,
      }))
      .sort((left, right) => left.projectId.localeCompare(right.projectId)),
    unassignedIds,
  }
}

export function projectForNewRecord(evidence: WorkspaceEvidence, memory: readonly MemoryRule[]): string | null {
  if (evidence.repoId === null || evidence.repoId.length === 0) {
    return null
  }
  const remembered = memory.find((rule) => rule.repoId === evidence.repoId)
  if (remembered !== undefined) {
    return remembered.projectId
  }
  return `repo:${evidence.repoId}`
}

export function rememberSelected(
  selected: readonly { readonly repoId: string | null }[],
  projectId: string,
  existing: readonly MemoryRule[],
): readonly MemoryRule[] {
  const next = new Map(existing.map((rule) => [rule.repoId, rule.projectId]))
  for (const item of selected) {
    if (item.repoId !== null && item.repoId.length > 0) {
      next.set(item.repoId, projectId)
    }
  }
  return [...next.entries()].map(([repoId, mapped]) => ({ repoId, projectId: mapped }))
}
