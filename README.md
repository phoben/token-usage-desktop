# Token Usage Desktop

Windows 上的本地 Token 用量账本。应用离线运行、无需登录，用来查看本机 Codex 与 Claude Code 的用量。

当前仍在早期开发：仓库里有产品需求、开发约定和界面原型，采集与统计还在继续做。行为以 [docs/PRD.md](docs/PRD.md) 为准，术语见 [CONTEXT.md](CONTEXT.md)。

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

- `pnpm dev`：启动开发环境
- `pnpm typecheck`：类型检查
- `pnpm lint`：代码检查
- `pnpm test`：运行行为测试
- `pnpm build`：构建主进程、预加载脚本和界面

这不是要发布到 npm 的包。`node_modules/`、构建输出和本地数据库不会进入版本库。

## 许可证

仓库许可证定为 MIT。许可证文件随开源包装补上。
