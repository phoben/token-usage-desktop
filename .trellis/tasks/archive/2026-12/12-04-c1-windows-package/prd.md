蓝图: C1

# C1 安装包验收

Windows 安装版要能离线打开、查询和导出，原生模块按 Electron ABI 加载。发布流程使用这份验证过的安装包配置。

## 验收约定

蓝图 C1 的验收是 PRD 成功标准「本地数据边界」，以及 PRD 风险表里托盘、退出、用户登录、跨午夜与离线运行。测不到的项目写成缺口，不算通过。

依赖 B7 和 B8，这两项已完成。B9 的安装版回归也留在这里，不因 B9 通过而算完成。

本地数据边界：断网、不登录仍能打开、筛选已采集记录和导出。库、导出和应用自己的诊断日志里，会话标题、提问、回复正文的持久化检出数为 0。

打包入口是 `electron-builder.yml`；仓库命令 `pnpm pack:win`（`pnpm build` + `electron-builder --win nsis --publish never`）。产品名 Token Usage，appId `local.token-usage.desktop`，输出目录 `release/`，Windows 目标是 nsis，图标 `resources/icon.ico`。`package.json` 版本是 `0.0.0`。`electron-builder` 26.18.0 是开发依赖。配置里 `npmRebuild` 为 false，安装包里的 `better-sqlite3` 是否按 Electron ABI 加载，必须在不覆盖现有安装的前提下单独验证。打出安装包后须记录路径、大小、SHA-256 与**构建时**的 git 提交，不启动、不安装则只算「已生成未验」。

## 本阶段不做

不推送、不合并、不发布。不运行安装包，不覆盖所有者正在使用的安装和用户数据。未打包时用户数据目录带 `-dev`；打包后的程序会使用正式用户数据目录，所以不启动打包产物。

登录启动、休眠、正常托盘退出、实际安装、完整断网和 S4 仍要在隔离获准的环境里补验。本记录不在现用宿主上安装、改登录项或休眠。

## 已验

安装包是 `C:\Users\NINGMEI\AppData\Local\token-usage-b-isolate\release\Token Usage Setup 0.0.0.exe`，版本 0.0.0，SHA-256 `0906210841cfb269b8f9bdb0829c976ea817f699d581fdeb11065dc83d2a9a93`。源码元数据对应 `51359fa261a26bfcd729678bc6b73b29c6c154ae`。质量岗两次从这份 NSIS 解出的 x64 程序能加载包内 SQLite，3 项迁移通过，隔离账本重启后仍在，标准关窗后在真实托盘驻留。

## 未验

正常托盘退出、实际安装、重登录、完整断网、S4 和可重现构建尚未验证。S4 按质量岗原词保留。这些缺口不算通过。所有者当时未提交的侧栏和窗口外观不在上述已验安装包里。

## 已生成未验

2026-12-04 从 `c1101de814d167807dfb219bd743e72fe34e56e7` 打出未签名安装包 `C:\Users\NINGMEI\AppData\Local\token-usage-c1-c1101de\release\Token Usage Setup 0.0.0.exe`，版本 0.0.0，121975131 字节，SHA-256 `0abf279159ba724fce502f2e286930df693622e8cd6f0c7c99578b90cbd5c47b`。没有执行安装，也没有启动。它不能继承上一份包的 SQLite、迁移或托盘验收。

2026-12-04 自工作区根目录 `pnpm pack:win` 生成 `E:\Develop\token-usage-desktop\release\Token Usage Setup 0.0.0.exe`，版本 0.0.0，125420061 字节，SHA-256 `8f3b333d870a8ce5a9f7e40069b2c073261ae1a051f21b6ae45996c6439c8679`。构建时 `git rev-parse HEAD` 为 `9d7029a55feed0f12f9d984f443b9ba9b5673c6d`，但当时存在大量未提交改动，产物反映当前工作区。含 11 项迁移、Grok 生产注册、D4/D5 等增量。未启动、未安装，不继承 `090621…` 验收。

## 2026-12-04 推送后 `b9ac5af` 隔离复验（进行）

源码 `b9ac5af202fa061afe5b8e1b7865ffab1b0b7db9`（已推送 `origin/main`）。worktree `C:\Users\NINGMEI\AppData\Local\token-usage-c1-b9ac5af` 执行 `pnpm install --frozen-lockfile`、`pnpm build`、`pnpm exec electron-builder --win nsis --publish never`。产物 `release\Token Usage Setup 0.0.0.exe`，125052573 字节，SHA-256 `9b56375380e61f6b1e504cb72a3bb694906946037facd3e7e73ed2e783c03cbf`。

隔离目录 `C:\Users\NINGMEI\AppData\Local\token-usage-c1-verify-b9ac5af` + `TOKEN_USAGE_USER_DATA` 启动 `win-unpacked\Token Usage.exe`：`ledger.sqlite` 创建，`schema_migrations` 11 行（至 `0011_project_groups`），`project_groups` 种子 1；`%APPDATA%\Token Usage\ledger.sqlite` 未创建。关窗后进程仍在托盘；同一隔离目录再次启动后迁移仍为 11、库大小保持。UI 走通「导出当前范围」保存对话框，页脚由「正在写入」回到「就绪」。截图：`.trellis/tasks/archive/2026-12/12-04-c1-windows-package/evidence/screenshots/b9ac5af-packaged-ledger.png`。

**所有者收口（2026-12-04）**：在 `b9ac5af` / `9b563753…` 候选上，托盘菜单「退出」与 NSIS 实际安装已手验通过（验收约定下的隔离/安装方式）。

**C1 状态：已完成（2026-12-04）**。首版接受记录、不阻塞签收的缺口：重登录、完整断网、S4、可重现构建（两次干净构建哈希一致）。
