<!-- TRELLIS:START -->
# Trellis Instructions

These instructions are for AI assistants working in this project.

This project is managed by Trellis. The working knowledge you need lives under `.trellis/`:

- `.trellis/workflow.md` — development phases, when to create tasks, skill routing
- `.trellis/spec/` — package- and layer-scoped coding guidelines (read before writing code in a given layer)
- `.trellis/workspace/` — per-developer journals and session traces
- `.trellis/tasks/` — active and archived tasks (PRDs, research, jsonl context)

If a Trellis command is available on your platform (e.g. `/trellis:finish-work`, `/trellis:continue`), prefer it over manual steps. Not every platform exposes every command.

If you're using Codex or another agent-capable tool, additional project-scoped helpers may live in:
- `.agents/skills/` — reusable Trellis skills
- `.codex/agents/` — optional custom subagents

Managed by Trellis. Edits outside this block are preserved; edits inside may be overwritten by a future `trellis update`.

<!-- TRELLIS:END -->


# Token Usage Desktop 项目基础规范

## 开工前读什么

- **涉及产品行为或验收**：先读 [PRD](docs/PRD.md) 和 [术语表](CONTEXT.md)。`docs/需求文档.md` 是原始需求记录；有冲突或评审稿未确认的行为，先提请确认。
- **涉及任务范围或进度**：先读 [开发蓝图](docs/蓝图.md)。完成、改变范围、新增或废弃能力时回写对应条目和变更记录。行为验收仍以 PRD 为准。
- **新增、移动或组织文件**：先读 [项目目录规范](docs/project-structure.md)。其中是本项目的落点约定，优先于 Trellis 通用目录示例；尚不存在的目录按任务需要创建。
- **开始实现或审核**：按 [Trellis 工作流](.trellis/workflow.md) 确认任务与阶段；读取 [通用规范](.trellis/spec/shared/index.md)，再按改动加载 [前端](.trellis/spec/frontend/index.md) 或 [主进程](.trellis/spec/backend/index.md) 规范。IPC 跨层改动同时加载两侧规范；有上下文清单的执行模式，将相关规范明确加入实施及审核清单。
- 建立新工作区：在执行新任务需要创建新worktree时，请使用orca cli来打开新工作区，而不是直接在当前会话切换分支；
- **新增或改造工具采集（Codex / Claude Code 同类）**：必须先读 [.trellis/spec/backend/tool-source-adapter.md](.trellis/spec/backend/tool-source-adapter.md) 与 [sqlite-ledger.md](.trellis/spec/backend/sqlite-ledger.md)；行为验收仍以 [PRD](docs/PRD.md) 为准。
- **原型和 UI**：先读 [原型方向](docs/原型方向.md)；有已确认原型时以确认稿为准。原型只用样例数据，不接正式采集链路。
- **发版**：先读 [发版方案](docs/发版方案.md)，并按技能 `release` 执行。云侧一次性准备与隔离安装验收仍以 [在线更新-人工发布与验收](docs/在线更新-人工发布与验收.md) 为准。

## 不可跨越的边界

- 保持 Windows 单应用、离线、免登录。技术栈以 PRD 为准：Electron、better-sqlite3、TypeScript、React 19、TanStack Query、Ant Design、Tailwind CSS、Vite、electron-builder。通用模板中的 Drizzle、Zod、electron-store、其他打包器以及鉴权模块不是已选依赖或功能；引入新依赖、改业务口径或扩大范围前先确认。
- **主进程**拥有日志采集、聚合、SQLite、文件导出及 Windows 生命周期；**preload**只桥接显式接口；**renderer**只负责 UI 和查询状态；**shared**只放跨进程契约与无运行时依赖的纯逻辑。不得向 renderer 暴露原始 `ipcRenderer`、通用文件读写、任意 SQL 或原始日志。默认开启隔离与沙盒、关闭 Node 集成；主进程收到 IPC 后做运行时校验，TypeScript 类型不替代校验。
- **数据**：来源只读，正文与标题不得进入数据库、应用日志、导出、测试样本或原型。正式数据目录与开发、测试隔离。统计保留发生时间，按 Windows 时区派生统计日；复扫和补算不重计，缺值不当作零，页面与导出共用聚合口径。修改存储结构时做版本化迁移，已发布迁移不原地修改。
- **实现**：使用 TypeScript 严格模式。数据规则集中在明确的业务模块，不在组件、IPC handler 或 Excel 生成器分别计算。Ant Design 管交互组件和主题，Tailwind 管布局；功能私有代码先留在功能目录。

## 交付前

按任务验收项列明改动、检查命令与结果。命令读取实际 `package.json`；不存在的检查记为未配置，不报通过。任务若改变了用户能看见的界面，完成时必须附上实际运行窗口的截图作为交付证据；单测和类型检查不能代替。纯主进程、数据库、契约、脚本或文档，且窗口上看不出差别时，验收写明「截图不适用」。没有合格截图不得把该任务标为通过。统计/采集改动至少验证缺字段、复扫或补算对账；IPC 改动验证合法请求与拒绝无效输入；Windows 生命周期、原生模块或打包改动以安装版验证，无法实测则标明缺口。依工作流补足需要长期执行的分层规则，不复制 PRD 或目录树到多个入口。仅在用户授权时提交、推送或发布。
