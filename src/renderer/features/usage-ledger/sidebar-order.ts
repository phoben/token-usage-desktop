export type SidebarProject = {
  readonly id: string
  readonly name: string
  readonly today: number | null
  readonly remoteUrl?: string | null
  readonly ownerName?: string | null
  readonly authorName?: string | null
  readonly authorEmail?: string | null
  readonly branchName?: string | null
}

export function sortSidebarProjects(projects: readonly SidebarProject[]): SidebarProject[] {
  return [...projects].sort((left, right) => {
    const leftAmount = usageAmount(left.today)
    const rightAmount = usageAmount(right.today)
    if (leftAmount === null && rightAmount === null) {
      return byName(left, right)
    }
    if (leftAmount === null) {
      return 1
    }
    if (rightAmount === null) {
      return -1
    }
    if (leftAmount !== rightAmount) {
      return rightAmount - leftAmount
    }
    return byName(left, right)
  })
}

function usageAmount(today: number | null): number | null {
  if (today === null || !Number.isFinite(today) || today === 0) {
    return null
  }
  return today
}

function byName(left: SidebarProject, right: SidebarProject): number {
  return left.name.localeCompare(right.name, 'zh-CN')
}
