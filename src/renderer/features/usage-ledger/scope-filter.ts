import type { ReportQuery } from '@shared/contracts/usage-report'

export const ALL_SCOPE = 'all'

export type ScopeFilter =
  | { readonly kind: 'all' }
  | { readonly kind: 'group'; readonly groupId: string }
  | { readonly kind: 'project'; readonly projectId: string }

export function groupFilterId(groupId: string): string {
  return `group:${groupId}`
}

export function parseScopeFilter(filterId: string): ScopeFilter {
  if (filterId === ALL_SCOPE) {
    return { kind: 'all' }
  }
  if (filterId.startsWith('group:')) {
    const groupId = filterId.slice('group:'.length)
    if (groupId.length > 0) {
      return { kind: 'group', groupId }
    }
  }
  return { kind: 'project', projectId: filterId }
}

export function scopeToQuery(filterId: string): Pick<ReportQuery, 'projectId' | 'groupId'> {
  const scope = parseScopeFilter(filterId)
  if (scope.kind === 'all') {
    return { projectId: null, groupId: null }
  }
  if (scope.kind === 'group') {
    return { projectId: null, groupId: scope.groupId }
  }
  return { projectId: scope.projectId, groupId: null }
}