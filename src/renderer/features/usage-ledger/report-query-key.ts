import type { ReportQuery } from '@shared/contracts/usage-report'

export function reportQueryKey(query: ReportQuery): string {
  return [query.startDay, query.endDay, query.projectId ?? '-', query.groupId ?? '-'].join('|')
}