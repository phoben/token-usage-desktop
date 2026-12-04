# 设计：项目分组

## 存储（`0011_project_groups.sql`）

- `project_groups(group_id, name, position, built_in)`
- `projects.group_id` 默认 `default`；`projects.sidebar_position` 组内顺序
- 种子：`default` / 「默认分组」/ `built_in=1`

## 契约

- `ReportQuery` 增加 `groupId: string | null`，与 `projectId` 互斥
- `UsageReport` 增加 `groupReferences`、`sidebarLayout`（或等价布局 DTO）
- `DesktopApi.groups`: `list`, `create`, `delete`, `applyLayout`

## 报表

- `report.ts`：`select()` 按 `groupId` 过滤成员；`groupReferences()` 汇总今日用量
- `presentReport`：`all` → 分组行；`group` → 仓库行；`project` 不变
- `export-snapshot`：范围与屏幕一致

## 前端

- 依赖 `@dnd-kit/core`、`@dnd-kit/sortable`
- `scopeId`: `all` | `group:{id}` | `project:{id}`
- 分组展开状态：`localStorage` `ledger-group-expanded`
- 设置弹窗：分组 CRUD（无拖拽）