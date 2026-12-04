export type SidebarTipInput = {
  readonly id: string
  readonly name: string
  readonly remoteUrl?: string | null
  readonly ownerName?: string | null
  readonly authorName?: string | null
  readonly authorEmail?: string | null
  readonly branchName?: string | null
}

export type SidebarTipLine = {
  readonly label: string
  readonly value: string
}

export function sidebarTipLines(project: SidebarTipInput): readonly SidebarTipLine[] {
  if (project.id === 'all') {
    return [{ label: '范围', value: '用量概览' }]
  }
  const lines: SidebarTipLine[] = [
    { label: '仓库名称', value: present(project.name) ?? '未命名仓库' },
    { label: '作者', value: formatAuthor(project.authorName, project.authorEmail) ?? '暂无' },
  ]
  const remoteUrl = present(project.remoteUrl)
  if (remoteUrl !== null) {
    lines.push({ label: '远程地址', value: remoteUrl })
  }
  const ownerName = present(project.ownerName)
  if (ownerName !== null) {
    lines.push({ label: '所有者', value: ownerName })
  }
  const branchName = present(project.branchName)
  if (branchName !== null) {
    lines.push({ label: '分支', value: branchName })
  }
  return lines
}

function formatAuthor(name: string | null | undefined, email: string | null | undefined): string | null {
  const authorName = present(name)
  const authorEmail = present(email)
  if (authorName !== null && authorEmail !== null) {
    return `${authorName} <${authorEmail}>`
  }
  return authorName ?? authorEmail
}

function present(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length === 0 ? null : trimmed
}
