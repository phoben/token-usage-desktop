import { ALL_SCOPE, groupFilterId, parseScopeFilter } from './scope-filter'

export type IndicatorLayoutGroup = {
  readonly groupId: string
  readonly projectIds: readonly string[]
}

/** 收起分组时，选中其内仓库则把指示条落到分组行上。 */
export function resolveIndicatorTarget(
  activeId: string,
  layout: readonly IndicatorLayoutGroup[],
  expandedGroups: ReadonlySet<string>,
): string {
  if (activeId === ALL_SCOPE) {
    return ALL_SCOPE
  }
  const scope = parseScopeFilter(activeId)
  if (scope.kind === 'group') {
    return activeId
  }
  if (scope.kind === 'project') {
    for (const group of layout) {
      if (group.projectIds.includes(scope.projectId)) {
        if (!expandedGroups.has(group.groupId)) {
          return groupFilterId(group.groupId)
        }
        return scope.projectId
      }
    }
  }
  return activeId
}
