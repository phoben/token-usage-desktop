# Ledger presentation

How the live screen turns `UsageReport` into rows, totals, path cards, and the title-bar icons. `build-ledger.ts` remains the prototype fixture path. `presentReport` is the live path.

## 1. Scope / Trigger

Use this when changing the ledger tree, the total line, excluded-workspace copy, workspace paths, duration cells, or the title-bar theme and settings icons.

## 2. Signatures

```ts
export function presentReport(report: UsageReport, filterId: string): LedgerView
export function parseScopeFilter(filterId: string): ScopeFilter
export function scopeToQuery(filterId: string): Pick<ReportQuery, 'projectId' | 'groupId'>
export function shareLedgerView(previous: LedgerView | null, next: LedgerView): LedgerView
export function describeReportHeader(projectFilter: string, report: UsageReport): ReportHeader

export type WorkspacePathItem = { readonly path: string; readonly excluded: boolean }
export type OmittedWorkspace = { readonly label: string; readonly excludedBy: string }
```

Title bar, and only these two imports:

```ts
import { Contrast, Settings } from 'lucide-react'
import { GitHubIcon } from './icons'
```

The theme and settings Lucide icons use `className="h-[18px] w-[18px]"` and `strokeWidth={1.75}`. The GitHub button uses `GitHubIcon` from `icons.tsx` at the same size.

## 3. Contracts

`UsageReport.projectsInScope` nests workspace, tool, `sessions`, then models. `presentReport` maps that order.

Scope filter ids: `all`, `group:{groupId}`, or a `projectId`. `groupId` and `projectId` are mutually exclusive in `ReportQuery`; export and待归属明细 use the same scoped query as the ledger totals.

Padding from the all-projects root is **group 20, project 44, workspace 68, tool 92, session 116, model 140**. A **group** scope starts at project 20. A single **project** starts at workspace 20.

The sidebar lists **概览** first, then `sidebarLayout` groups (expand/collapse persisted in `ledger-group-expanded`). Group rows show **today** from `groupReferences`. Drag-and-drop order calls `groups.applyLayout` and is disabled when the sidebar is collapsed or narrow (same rule as the resize handle at 1080px).

The screen refetches when the date, tool, or model filter changes, when a scan commit publishes `updated`, and when the window becomes visible again. It does not refetch on the scan interval. `shareLedgerView` keeps the previous row object when that row's name, detail, and totals are unchanged, so an unchanged table does not render again. A background refresh leaves the current rows in place.

Within each group, projects with a non-zero today total come first, largest first; ties use `zh-CN` name order. Zero or unknown today totals stay at the bottom. A tie uses the project name in `zh-CN` order. Projects whose today total is missing or zero stay at the bottom, also by name. The assignment project list stays in name order.

Hovering a sidebar project shows `sidebarTipLines`: `仓库名称`, `作者`, then `远程地址`, `所有者`, and `分支` when those values are non-blank. A missing author is `暂无`. `全部` is only `范围` / `全部项目`. Absolute workspace paths stay on the path card and are not copied into the tip. The tip is shown when the sidebar is expanded and when it is the 72px icon column.

`ReportUsage.duration` is `known`, `unknown`, or `unsupported`. The cell value is `durationMs: number | null` plus `durationUnsupported`. `DurationAmount` renders `不适用` when unsupported, `—` when null or not finite, and `formatDuration` for a known number including `0`. The tooltip for a known value is `${ms} 毫秒`.

`report.omittedWorkspaces` lists directory labels removed from the current query by an excluded root. `totalLabel` stays the historical sentence when the list is empty. When it is not empty:

| Scope | Pending unassigned | Label |
| --- | --- | --- |
| All | yes | `当前范围总计（含待归属，不含已排除工作区）` |
| All | no | `当前范围总计（不含已排除工作区）` |
| One project |  | `当前项目总计（不含已排除工作区）` |

`exclusionNote` is `null` when nothing was omitted. Otherwise it is `合计不含 ${roots} 下的 ${count} 个工作区。` Roots are unique `excludedBy` values. More than three roots show the first three plus `等 N 个目录`.

`describeReportHeader('all', ...)` returns `workspacePaths: []`. For one project, absolute `workspaceLabels` become path items. A label is absolute when it contains `/` or `\`, or starts with a drive letter. `excluded` is true when the label is in `excludedWorkspaceLabels`. Non-absolute labels, remote URL, owner, author, and branch stay in the subtitle. `WorkspacePathList` is collapsed by default and returns `null` when there are no paths. Its count line includes `已排除 N 个` when any item is excluded.

The theme button always shows `Contrast`. Click opens a dropdown with `浅色`, `深色`, and `自动`. `aria-label` and `title` name the current mode and that the user can choose a theme. The GitHub button uses `GitHubIcon` and opens `PROJECT_REPOSITORY_URL` through `window.openRepository`. `aria-label` is `在浏览器中打开 GitHub 开源仓库`, `title` is `GitHub 开源仓库`. The settings button `aria-label` is `打开设置窗口`.

## 4. Validation & Error Matrix

| Condition | Result |
| --- | --- |
| Duration state `unsupported` | Visible text `不适用`, not `0` and not `—` |
| Duration state `unknown` or a missing total | `—` |
| Duration state `known` and value `0` | `0 毫秒` |
| `omittedWorkspaces.length === 0` | No exclusion suffix and `exclusionNote === null` |
| Project filter is `all` | No workspace path card |
| `lucide-react` import other than `Settings` and `Contrast` | Do not add it for this screen |

## 5. Good / Base / Bad Cases

- Good: an excluded catalog path stays on the card with `已排除`, and the total names the exclusion root that actually removed rows from this range.
- Base: no excluded directories. Totals use the original `当前范围总计（含待归属）` or `当前项目总计`. The path card lists paths with no excluded badge.
- Bad: dropping excluded paths from the card, or rendering an unknown duration as `0`.

## 6. Tests Required

- `src/renderer/features/usage-ledger/present-report.test.ts` asserts session nesting and the exclusion total sentence `当前范围总计（含待归属，不含已排除工作区）` plus `合计不含 D:/work/bots 下的 2 个工作区。`
- `src/renderer/features/usage-ledger/report-header.test.ts` asserts an absolute path is absent from the subtitle and an excluded path is `{ path, excluded: true }`.
- `src/main/services/usage/report.test.ts` asserts `excludedWorkspaceLabels` and `omittedWorkspaces` for a catalog path inside the excluded root and a sibling path outside it.

## 7. Wrong vs Correct

#### Wrong

```tsx
import * as icons from 'lucide-react'
<icons.Sun className="h-[19px] w-[19px]" />
<span>{durationMs ?? 0}</span>
```

#### Correct

```tsx
import { Contrast, Settings } from 'lucide-react'
import { GitHubIcon } from './icons'
<Contrast className="h-[18px] w-[18px]" strokeWidth={1.75} />
<DurationAmount value={totals.durationMs} unsupported={totals.durationUnsupported === true} />
```
