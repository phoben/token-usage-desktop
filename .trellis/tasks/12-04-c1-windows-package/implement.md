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
