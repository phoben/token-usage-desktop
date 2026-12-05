# Token Usage Desktop 项目目录规范

首版采用 **单应用仓库，按 Electron 进程划分源码，进程内再按功能组织**。目前没有第二个应用或需要独立发布的共享包，不预先引入 monorepo。以下为新增文件的约定，不代表目录已创建；已有文件继续留在原位。

## 目录树

```text
token-usage-desktop/
├── AGENTS.md                     # 项目级协作规则、规范入口
├── CONTRIBUTING.md               # 贡献流程、检查命令、适配器入口
├── LICENSE                       # MIT
├── CONTEXT.md                    # 领域术语：项目、工作目录、统计日等
├── docs/
│   ├── PRD.md                    # 产品范围、行为、验收规则
│   ├── 蓝图.md                   # 任务规划、进度、依赖与交接
│   ├── ADAPTER.md                # 工具适配器索引（链到 PRD 交付清单与 spec）
│   ├── PRIVACY.md                # 面向用户的隐私说明
│   ├── 需求文档.md               # 原始需求记录，保留
│   ├── 原型方向.md               # 原型方案和取舍记录，保留
│   ├── 工作区接续.md             # 已有接续记录，保留
│   ├── project-structure.md      # 本目录规范
│   ├── 发版方案.md               # 日常 tag 发版；代理走 release 技能
│   ├── prototypes/              # 已定稿的原型说明、截图、评审结论
│   └── adr/                     # 已确认的长期技术决策，按需新增
├── .github/
│   ├── workflows/                # CI（typecheck、lint、test）
│   └── ISSUE_TEMPLATE/           # Bug / 功能 Issue 表单
├── .oil-ui/                      # Oil UI 本机探索区，按现有规则忽略
├── prototypes/                   # 需纳入版本管理的可运行原型，按需新增
├── src/
│   ├── main/                     # Electron 主进程
│   │   ├── index.ts              # 应用入口：组装服务、注册 IPC
│   │   ├── platform/             # 窗口、托盘、开机启动、恢复等系统集成
│   │   ├── ipc/                  # handler：校验请求、调用业务、转换结果
│   │   ├── db/                   # SQLite 连接、SQL 实现、迁移
│   │   │   └── migrations/       # 单调递增、可追踪的迁移文件
│   │   └── services/             # 以业务职责划分
│   │       ├── ingestion/        # 扫描、增量、历史回填
│   │       │   └── sources/      # Codex、Claude Code 各自的读取与解析
│   │       ├── attribution/      # 仓库、工作树识别及手动补归属
│   │       ├── reporting/        # 筛选、日结、覆盖状态与统一报表查询
│   │       ├── export/           # 工作簿快照、生成、保存
│   │       └── settings/         # 用户设置及其应用
│   ├── preload/
│   │   └── index.ts              # contextBridge 桥接入口
│   ├── renderer/
│   │   ├── index.html            # Vite 页面入口，路径与配置一致
│   │   ├── main.tsx
│   │   ├── app/                  # 根组件、全局 Provider 和应用壳
│   │   ├── features/             # 用量账本、来源诊断、待归属、设置等
│   │   ├── components/           # 跨功能复用的界面组件
│   │   └── styles/               # 主题、设计变量、Tailwind 入口
│   └── shared/
│       └── contracts/            # IPC 通道、请求/结果 DTO、桥接接口
├── tests/
│   ├── fixtures/                 # 合成或脱敏样本、期望报表与迁移数据
│   ├── integration/              # SQLite、采集到统计、导出一致性
│   └── e2e/                      # Electron 窗口和 Windows 安装版验收
├── resources/                    # 图标等需随安装包提供的源资产
├── scripts/                      # 有复用价值的构建、校验或开发辅助脚本
├── .trellis/                     # 工作流、分层开发规范和任务记录
├── package.json                   # 单一应用入口；构建配置放根目录
├── out/                          # 加工后的可执行应用文件，不提交
└── release/                      # 安装包及发布产物，不提交
```

## 放置和依赖规则

| 变更 | 放在哪里 | 边界 |
| --- | --- | --- |
| 新增日志格式或工具 | `src/main/services/ingestion/sources/` | 仅适配器了解来源格式；先输出规范化的统计记录，再做归属和聚合。实现前读 `.trellis/spec/backend/tool-source-adapter.md`。 |
| 统计、归属或导出规则 | `src/main/services/<业务>/` | 报表和导出共用统计结果；SQL 放 `main/db/`，handler 不直接拼查询或计算用量。 |
| 新增跨进程接口 | `shared/contracts/` 定契约，`main/ipc/` 验证和调用，`preload/` 桥接 | renderer 通过桥接使用，不 import preload 或 main；preload 不 import main。main、preload、renderer 均可依赖 shared，不允许 shared 反向依赖 Electron、Node、React 或 SQLite。 |
| 新增界面或查询 Hook | `src/renderer/features/<功能>/` | 组件、Hook、查询键和功能私有状态就近组织；真正跨功能复用后才提取到公共层。不要再建与 `features/` 平行的通用业务 `modules/`。 |
| 新增测试或样本 | 单元测试就近放 `*.test.ts(x)`；跨层测试放 `tests/` | 固定时钟和时区，使用临时库；版本库只收合成或已脱敏的样本，不接本机数据目录。 |
| 任务规划与进度 | `docs/蓝图.md` | 记录状态、依赖、交接和变更，验收引用 PRD。动手时才为当前条目建 Trellis 任务。 |
| 新增约定、决策或任务记录 | 根 `AGENTS.md` / `.trellis/spec/` / `docs/adr/` / `.trellis/tasks/` | 全局规则、分层细则、长期决策、短期任务各有归处。长期规范不从任务归档里找，ADR 写背景和取舍，不复述目录或 PRD。 |

上表中 `main/`、`preload/`、`renderer/`、`shared/` 简称均指 `src/` 下对应目录。Electron 的进程分工及桥接边界参考 [官方进程模型](https://www.electronjs.org/docs/latest/tutorial/process-model)和[安全指南](https://www.electronjs.org/docs/latest/tutorial/security)。

## 原型、构建和运行数据

- **原型**：探索继续留在被忽略的 `.oil-ui/`。方案、截图、操作路径和验收结论放 `docs/prototypes/`；只有确需团队复跑时，才把可运行且只依赖样例数据的原型放根 `prototypes/`，附启动说明。它不引用正式采集、不进入生产构建，也不替代正式 UI。原型文档只保留一份权威说明，可用相对链接指向原型。
- **构建**：首次搭建时按上面的目录配置 Vite 和 electron-builder，分别验证入口、原生模块和安装包包含范围。明确配置应用输出和安装包的不同路径，打包只接受应用产物和需要的资源，排除原型、测试夹具、工作区配置与历史日志。以实际构建配置和脚本为准，不提交生成物。
- **运行数据**：SQLite、配置和应用日志放 [Electron 用户数据目录](https://www.electronjs.org/docs/latest/api/app#appgetpathname)或其专用子目录，不写入源码、安装目录或仓库；开发、测试、正式版使用不同数据路径。导出写到用户在系统保存窗口选择的位置，不作为仓库资产。
- **命名**：新增工程目录和普通 TS/文档文件使用小写短横线，React 组件文件使用 PascalCase，Hook 使用 `useXxx.ts`，测试沿用被测文件名加 `.test`；保留 PRD、ADR 等约定入口和已存在的中文文档文件名，不做无关改名。
