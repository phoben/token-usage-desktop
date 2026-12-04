export type LayoutGroupDraft = {
  readonly groupId: string
  readonly projectIds: readonly string[]
}

export function moveProjectInLayout<T extends LayoutGroupDraft>(
  layout: readonly T[],
  projectId: string,
  targetGroupId: string,
): readonly T[] {
  const source = findProjectLocation(layout, projectId)
  if (source === null || source.groupId === targetGroupId) {
    return layout
  }
  const next = layout.map((group) => ({ ...group, projectIds: [...group.projectIds] }))
  const sourceGroup = next[source.groupIndex]
  if (sourceGroup === undefined) {
    return layout
  }
  sourceGroup.projectIds.splice(source.index, 1)
  const targetGroupIndex = next.findIndex((group) => group.groupId === targetGroupId)
  const targetGroup = next[targetGroupIndex]
  if (targetGroup === undefined) {
    return layout
  }
  targetGroup.projectIds.push(projectId)
  return next
}

function findProjectLocation(
  layout: readonly LayoutGroupDraft[],
  projectId: string,
): { readonly groupIndex: number; readonly index: number; readonly groupId: string } | null {
  for (let groupIndex = 0; groupIndex < layout.length; groupIndex += 1) {
    const group = layout[groupIndex]
    if (group === undefined) {
      continue
    }
    const index = group.projectIds.indexOf(projectId)
    if (index >= 0) {
      return { groupIndex, index, groupId: group.groupId }
    }
  }
  return null
}