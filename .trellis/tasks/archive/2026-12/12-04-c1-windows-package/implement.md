# C1 执行顺序

1. 工作区干净并有完整源码 SHA 之后，才运行 `pnpm exec electron-builder --win nsis`。产物留在 `release/`，不执行安装。
2. 记录安装包版本、路径和 SHA-256。版本来自 `package.json`，当前是 `0.0.0`。
3. 在隔离目录验证原生模块、离线打开、查询和导出。不写入所有者的正式用户数据。
4. 托盘、登录启动、休眠和跨午夜现场等到隔离获准的系统环境。缺环境就保持缺口，不标完成。
5. 不推送、不合并、不发布，除非另有授权。

## 2026-12-04 分项记录

质量岗对 SHA-256 `0906210841cfb269b8f9bdb0829c976ea817f699d581fdeb11065dc83d2a9a93` 做了独立验收。两次解出的 x64 程序能加载包内 SQLite，3 项迁移通过，隔离账本重启保留，标准关窗在真实托盘驻留。正常托盘退出、实际安装、重登录、完整断网、S4 和可重现构建仍未验证。源码元数据对应 `51359fa2`。没有在现用宿主上安装或改登录项、休眠。

## 2026-12-04 排除可见性之后

路径卡片已经给已排除目录标「已排除」，合计会写明扣掉的排除目录和少计的工作区个数。这些改动进入提交 `c1101de814d167807dfb219bd743e72fe34e56e7`。

同日在隔离目录 `C:\Users\NINGMEI\AppData\Local\token-usage-c1-c1101de` 执行 `pnpm install --frozen-lockfile`、`pnpm build`、`pnpm exec electron-builder --win nsis --publish never`。未签名安装包是 `release\Token Usage Setup 0.0.0.exe`，121975131 字节，SHA-256 `0abf279159ba724fce502f2e286930df693622e8cd6f0c7c99578b90cbd5c47b`。签名被跳过。没有执行安装，没有启动打包产物，没有覆盖 `token-usage-b-isolate` 里的已验包。旧包的 3 项迁移记录保持不动。第 3 步和第 4 步仍未做，不标完成。

## 2026-12-04 工作区增量包与质量门（未启动安装包）

仓库根目录 `pnpm pack:win` → `E:\Develop\token-usage-desktop\release\Token Usage Setup 0.0.0.exe`，125420061 字节，SHA-256 `8f3b333d870a8ce5a9f7e40069b2c073261ae1a051f21b6ae45996c6439c8679`。`git rev-parse HEAD` 为 `9d7029a55feed0f12f9d984f443b9ba9b5673c6d`，构建时工作区含未提交改动；按 `packaging.md` 只记为开发候选，非可重现发布候选。未启动、未安装。

同日自动化：`pnpm lint` 通过；`pnpm test` 151 项 0 失败；`pnpm test:db` 输出 `db check ok`（11 项迁移 + 探针 0012）。安装版 SQLite / 托盘 / 离线分项仍待隔离环境，不标 C1 完成。

## 2026-12-04 推送 `b9ac5af` 后

已 `git push origin main`。干净 worktree `token-usage-c1-b9ac5af` 构建 NSIS，`9b56375380e61f6b1e504cb72a3bb694906946037facd3e7e73ed2e783c03cbf`。隔离 `TOKEN_USAGE_USER_DATA` 验证 11 项迁移、正式 userData 未写入、关窗驻留、重启账本、UI 导出就绪。

## 2026-12-04 所有者收口

所有者确认：`b9ac5af` 安装包路径下托盘「退出」与 NSIS 实际安装验证通过。重登录、完整断网、S4、可重现构建仍记为缺口。蓝图 C1 已标 **已完成**（2026-12-04）。
