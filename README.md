<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="Token Usage Desktop：Windows 本机 AI 编码工具 Token 用量账本，离线可用、无需登录">
</p>

<p align="center"><a href="README.en.md">English</a></p>

<p align="center">
  <a href="https://github.com/phoben/token-usage-desktop/releases"><img src="https://img.shields.io/github/v/release/phoben/token-usage-desktop?label=release&color=2946DB" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/platform-Windows%2011-07080a" alt="Windows 11">
  <img src="https://img.shields.io/badge/login-none-07080a" alt="No login required">
  <img src="https://img.shields.io/badge/network-offline%20first-07080a" alt="Offline first">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-07080a" alt="MIT License"></a>
</p>

<p align="center"><strong>在 Windows 上把 Codex、Claude Code、Grok Build 的 Token 用量汇到一张本机账本里。</strong><br>按仓库项目归账，追查今天用了多少、是哪个项目或工具消耗的，并导出可对账的 Excel。</p>

---

## 界面一览

<p align="center">
  <img src="./assets/readme/showcase-main.png" width="100%" alt="用量概览：左侧按分组列出项目，右侧是 Token 指标、用量趋势、今日脉搏，左下角有待归属提醒（界面截图为演示数据）">
</p>

<p align="center">
  <sub>上图使用内置演示数据，仅用于展示布局与交互；你的本机数据不会上传。</sub>
</p>

<table>
  <tr>
    <td width="50%">
      <img src="./assets/readme/showcase-narrow.png" width="100%" alt="窄窗口下左侧收成首字图标栏，指标与趋势图改为单列排布">
      <sub>窄窗口：侧栏收成图标栏，关键操作仍可达</sub>
    </td>
    <td width="50%">
      <img src="./assets/readme/showcase-attribution.png" width="100%" alt="管理待归属用量：按工作区列出尚未归属的记录，选中后可归入目标项目，整体用量不变">
      <sub>待归属：把缺失项目身份的用量归到正确仓库</sub>
    </td>
  </tr>
</table>

---

<p align="center">
  <img src="./assets/readme/section-features.svg" width="100%" alt="为什么选择它">
</p>

| 能力 | 你会得到什么 |
| --- | --- |
| **本机归账** | 同一仓库的主目录、工作树和独立克隆合并为一个项目，项目名取自 `所有者/仓库名`。 |
| **同一口径** | 输入、输出、缓存命中、总量四项指标在筛选、展开与 Excel 导出中保持一致；缺值标缺，不按零算。 |
| **待归属可修正** | 暂时无法归仓的用量单独统计，可手动分配到目标项目，修正前后总用量不变。 |
| **离线优先** | 无需登录、不上传用量；正式安装版可在设置里检查公开更新，断网时仍可查询与导出。 |
| **隐私边界清晰** | 只保存统计与一句会话标题；完整回复、系统提示与认证信息不入库、不进导出。 |

当前生产采集支持 **Codex**、**Claude Code**、**Grok Build**（见 `src/main/services/ingestion/production-allowlist.ts`）。

---

<p align="center">
  <img src="./assets/readme/section-how.svg" width="100%" alt="工作原理">
</p>

<p align="center">
  <img src="./assets/readme/workflow.svg" width="100%" alt="用量采集链路：本机工具日志经适配器入账 SQLite，报表与 Excel 共用聚合口径">
</p>

应用启动后在本机**只读**各工具写入的统计日志，经适配器规范化与去重后写入 SQLite。你在单页账本里按日期、项目、工具、模型筛选；导出时读取与屏幕一致的报表快照。

常用路径：

1. 打开应用，默认进入 **今天 · 全部项目**，核对四项用量与数据覆盖。
2. 在左侧选项目，或在右侧改日期区间、工具与模型筛选。
3. 展开项目行，核对工具小计与工作区来源。
4. 有待归属记录时，从侧栏提醒进入弹窗分配。
5. 点击 **导出当前范围** 生成 `.xlsx`（汇总 + 明细两张表）。

---

<p align="center">
  <img src="./assets/readme/section-start.svg" width="100%" alt="开始使用">
</p>

### 用户：安装并使用

1. 从 [GitHub Releases](https://github.com/phoben/token-usage-desktop/releases) 下载最新 Windows 安装包并安装。
2. 确保本机已安装并使用过受支持的 AI 编码工具，应用会自动发现可读来源。
3. 首次打开可后台回填历史；今天的结果会先出现，较早日期逐步补齐。
4. 正式安装版可在设置里 **检查更新**；开发与未签名包不检查更新。

### 开发者：克隆与运行

**环境**

- Windows 11
- Node.js 22+
- pnpm 10+

```powershell
git clone https://github.com/phoben/token-usage-desktop.git
cd token-usage-desktop
pnpm install
pnpm dev
```

常用命令：

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 开发环境（`userData` 带 `-dev` 后缀，与安装版数据隔离） |
| `pnpm typecheck` | TypeScript 检查 |
| `pnpm lint` | ESLint |
| `pnpm test` | 行为单测（`src/**/*.test.ts`） |
| `pnpm test:db` | SQLite 迁移与入账冒烟（Electron） |
| `pnpm build` | 构建主进程、preload、界面 |
| `pnpm pack:win` | 构建并打出 Windows NSIS 安装包（`release/`，不签名） |

> 这不是发布到 npm 的包。`node_modules/`、构建输出和本地数据库不进入版本库。  
> 新增工具适配器须满足 [工具适配器规范](.trellis/spec/backend/tool-source-adapter.md) 的生产准入；仅实现代码不足以进入采集注册表。

---

## 文档与边界

| 文档 | 说明 |
| --- | --- |
| [产品需求（PRD）](docs/PRD.md) | 行为验收口径 |
| [术语表](CONTEXT.md) | 项目、工作区、统计日等定义 |
| [开发蓝图](docs/蓝图.md) | 任务进度与变更记录 |
| [隐私说明](docs/PRIVACY.md) | 读取、保存与导出边界 |
| [贡献说明](CONTRIBUTING.md) | 参与开发的方式 |
| [工具适配器接入](docs/ADAPTER.md) | 扩展新工具来源 |

**首版非目标**：跨设备同步、云端用量 API、WSL/多用户采集、费用估算、会话正文检索。Cursor 等未列入生产准入的工具虽有预埋代码，但不算已支持来源。

---

## 许可证

[MIT](LICENSE)