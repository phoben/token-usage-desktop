# Token Usage Desktop

Windows 上的本地 Token 用量账本。应用离线运行、无需登录，汇总本机 AI 编码工具的用量与项目归属。

当前生产采集支持 **Codex**、**Claude Code**、**Grok Build**（见 `src/main/services/ingestion/production-allowlist.ts`）。行为以 [docs/PRD.md](docs/PRD.md) 为准，术语见 [CONTEXT.md](CONTEXT.md)，任务进度见 [docs/蓝图.md](docs/蓝图.md)。

## 环境

- Windows 11
- Node.js 22 或更高版本
- pnpm 10 或更高版本

## 开发

```powershell
pnpm install
pnpm dev
```

常用命令：

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 开发环境（`userData` 带 `-dev` 后缀） |
| `pnpm typecheck` | TypeScript 检查 |
| `pnpm lint` | ESLint |
| `pnpm test` | 行为单测（`src/**/*.test.ts`） |
| `pnpm test:db` | SQLite 迁移与入账冒烟（Electron） |
| `pnpm build` | 构建主进程、preload、界面 |
| `pnpm pack:win` | 构建并打出 Windows NSIS 安装包（`release/`，不签名） |

新增工具适配器须满足 [.trellis/spec/backend/tool-source-adapter.md](.trellis/spec/backend/tool-source-adapter.md) 的生产准入；仅实现代码不足以进入采集注册表。

这不是发布到 npm 的包。`node_modules/`、构建输出和本地数据库不进入版本库。

## 仓库文档

- [贡献说明](CONTRIBUTING.md)
- [隐私说明](docs/PRIVACY.md)
- [工具适配器接入](docs/ADAPTER.md)

## 许可证

[MIT](LICENSE)