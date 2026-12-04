import type { ReportProjectReference, UsageReport } from '@shared/contracts/usage-report'

export type WorkspacePathItem = {
  readonly path: string
  readonly excluded: boolean
}

export type ReportHeader = {
  readonly title: string
  readonly subtitle: string
  readonly workspacePaths: readonly WorkspacePathItem[]
}

export function describeReportHeader(projectFilter: string, report: UsageReport): ReportHeader {
  if (projectFilter === 'all') {
    const count = report.projectReferences.length
    return {
      title: '全部项目',
      subtitle:
        count > 0
          ? `汇总 ${count} 个仓库在本机产生的 Token 用量，按工作区、工具与模型逐层核对。`
          : '查看本机 AI 工具的 Token 用量，按项目、工作区、工具和模型逐层核对。',
      workspacePaths: [],
    }
  }
  const project = report.projectReferences.find((item) => item.projectId === projectFilter)
  if (project === undefined) {
    return {
      title: projectFilter,
      subtitle: '当前仓库还没有可用的路径或作者信息。',
      workspacePaths: [],
    }
  }
  const described = formatProjectSubtitle(project)
  return {
    title: project.name,
    subtitle: described.subtitle,
    workspacePaths: described.workspacePaths,
  }
}

function formatProjectSubtitle(project: ReportProjectReference): { subtitle: string; workspacePaths: readonly WorkspacePathItem[] } {
  const excluded = new Set(project.excludedWorkspaceLabels)
  const workspacePaths = project.workspaceLabels.filter(isAbsolutePath).map((path) => ({
    path,
    excluded: excluded.has(path),
  }))
  const parts: string[] = project.workspaceLabels.filter((label) => !isAbsolutePath(label))
  if (project.remoteUrl !== null) {
    parts.push(project.remoteUrl)
  }
  const owner = project.ownerName
  const author = formatAuthor(project.authorName, project.authorEmail)
  if (owner !== null && author !== null) {
    parts.push(`${owner} · ${author}`)
  } else if (owner !== null) {
    parts.push(owner)
  } else if (author !== null) {
    parts.push(author)
  }
  if (project.branchName !== null) {
    parts.push(`分支 ${project.branchName}`)
  }
  if (parts.length === 0 && workspacePaths.length === 0) {
    return { subtitle: '当前仓库还没有可用的路径或作者信息。', workspacePaths }
  }
  return { subtitle: parts.join(' · '), workspacePaths }
}

function isAbsolutePath(label: string): boolean {
  return label.includes('/') || label.includes('\\') || /^[A-Za-z]:/.test(label)
}

function formatAuthor(name: string | null, email: string | null): string | null {
  if (name === null && email === null) {
    return null
  }
  if (name !== null && email !== null) {
    return `${name} <${email}>`
  }
  return name ?? email
}