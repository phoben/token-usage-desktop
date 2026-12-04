# 译栈 LingoStack 在线更新调研

调研仓库：`E:\Develop\LingoStack`（只读）。本仓库是 Electron + electron-builder，不能把译栈的 Tauri 插件或关于页组件直接装进来。可复用的是验签合同、发布顺序、COS/CDN 资源和同名云凭证的保管方式。

## 译栈怎么验证一次更新

客户端只认一个 HTTPS 稳定索引：`https://lsupdates.yugasoft.cn/channels/stable/latest.json`。日常配置里的公钥是空字符串，正式发布才注入公钥（`src-tauri/tauri.conf.json:35-43`，`src-tauri/tauri.release.conf.template.json:4-14`）。更新插件负责验签和安装（`src-tauri/src/lib.rs:184-187`）。Windows 安装模式是 `passive`。

清单由 `scripts/release-manifest.mjs:26-63` 生成。稳定版必须是不带预发布后缀的 SemVer。正文只收 Windows x64 NSIS 的 `.exe` 和旁边的 `.exe.sig`。签名字段是 `.sig` 文件的文本，不是下载地址。产物 URL 必须是 HTTPS。

`.sig` 的内容是整份 Minisign 签名文本的标准 Base64。验签程序先把公钥和签名从 Base64 解回 Minisign 文本，再用 `minisign-verify` 的 `PublicKey::verify(..., true)` 校验安装包字节和 trusted comment 上的全局签名（`src-tauri/src/bin/verify-updater-signature.rs:12-26`）。`true` 表示不能只验安装包字节、不验 trusted comment。同一文件的测试使用上游 `minisign-verify 0.2.5` 夹具，并拒绝篡改后的安装包和篡改后的签名（`:69-91`）。发布说明要求公共 CDN 验签使用同一个库和同一解码顺序（`.trellis/spec/lingostack-app/backend/auto-update-release.md:61`）。

因此，CDN 或清单被改写时，没有对应私钥就做不出能通过内置公钥的安装包。清单里的版本号本身不在签名里；客户端用清单版本和当前应用版本比较，再验下载到的字节。

## 用户侧行为

`src/stores/update-store.ts` 是唯一状态机。只有 `VITE_LINGOSTACK_UPDATER_ENABLED=true` 的签名 NSIS 才启用；开发和便携包不检查（`:15-18`）。状态是 idle、checking、available、downloading、installing、restarting、error。

- 启动后立刻静默检查，之后每 24 小时一次（`src/App.tsx:81-93`）。已经发现可用更新后停止周期检查。
- 自动检查失败不提示，也不把失败说成「已是最新」（`update-store.ts:92-99`）。
- 手动检查必须给出最新、可用或失败。
- 发现更新后不自动下载。用户点击后才下载；下载或安装失败时保留已验证的更新句柄，可以重试（`:110-150`）。
- 同一时刻只有一个检查或安装任务。
- Windows 由 NSIS passive 安装器退出当前进程并启动新版本。前端不再自己 relaunch。译栈记录的安装参数是 `/P /UPDATE /R`（`.trellis/tasks/08-31-auto-update/design.md` 的安装说明）。

界面在关于页和标题栏，不在账本主流程里。

## 发布与云资源

权威更新源是私有腾讯云 COS，经已备案域名 `lsupdates.yugasoft.cn` 的中国大陆 CDN 暴露。GitHub Releases 只做手动下载镜像，不是应用内 endpoint（`docs/adr/0002-domestic-authoritative-update-source.md`）。

对象布局（`docs/auto-update-manual-deployment-guide.md:111-124`）：

```text
<COS_PREFIX>/releases/<version>/windows-x86_64/<installer>.exe
<COS_PREFIX>/releases/<version>/windows-x86_64/<installer>.exe.sig
<COS_PREFIX>/manifests/<version>/latest.json
<COS_PREFIX>/channels/stable/latest.json
```

译栈的 `COS_PREFIX` 是 `lingostack`。CDN 把公开路径 `/releases/*`、`/manifests/*`、`/channels/*` 回源到带此前缀的对象。稳定索引是唯一可变对象，缓存为 no-cache 或极短 TTL。安装包和版本清单不可变、长缓存。Bucket 开版本控制，以便把稳定索引恢复到上一份健康内容。

不可变上传（`scripts/publish_immutable.py:46-80`）先认证下载已有对象，按 SHA-256 比较；不存在才用 `If-None-Match: *` 创建。禁止把 ETag 当成内容哈希。单对象上限 5 GB，走 `put_object`，不走分片上传。

发布顺序（`docs/release-auto-update.md:39-53`）：签名构建 → 不可变安装包和签名 → 从 CDN 下载 → Minisign 真验签 → GitHub Release → 不可变版本清单 → 最后覆盖 stable → 只刷新该 CDN 路径 → 公开回读版本。任一步失败不得手写 stable。

坏版本只向前修复（`docs/adr/0003-forward-only-auto-update-recovery.md`）：把 stable 恢复到上一健康版本，挡住还没升级的客户端，再发更高版本号。已经装上坏版本的用户用手动安装包重装，没有自动降级。

## 凭证与密钥保管

GitHub `production` 环境，每次发布要人工批准。

密钥（不得进仓库、日志、构建产物）：

- `TAURI_SIGNING_PRIVATE_KEY`
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
- `TAURI_UPDATER_PUBLIC_KEY`
- `COS_SECRET_ID`
- `COS_SECRET_KEY`

变量：`COS_BUCKET`、`COS_REGION`、`COS_PREFIX`、`CDN_DOMAIN`。

CAM 只允许该前缀下的 `HeadObject`、`GetObject`、`PutObject`，外加操作级 `PurgePathCache`（CDN 这一项的 resource 必须是 `*`）。没有删除、Bucket 管理和账号管理。私钥另有离线加密备份；客户端只内置一把公钥，轮换必须先发旧钥签名、内置新公钥的桥接版本（`docs/adr/0004-updater-signing-key-custody.md`）。

发布机固定安装 `cos-python-sdk-v5==1.9.44`、`tccli==3.0.1350.1`、`tencentcloud-sdk-python==3.0.1350`。安装后先跑 `scripts/check-tccli-compatibility.py`，再写任何对象。PowerShell 里每条原生命令下一行检查 `$LASTEXITCODE`。传给 Python 的路径和对象 key 走 argv，不拼进 `python -c`。

本调研没有读取、复制或记录任何 Secret 的值。

## 对本仓库的直接影响

| 译栈材料 | 处理 |
| --- | --- |
| `tauri-plugin-updater`、`update-store.ts`、关于页 | 不移植。运行时是 Tauri，界面也不是本仓库的 Ant Design 设置弹窗 |
| Minisign 验签顺序和 `verify(..., true)` | 在 Electron 主进程用同一夹具复现 |
| `release-manifest.mjs` 的清单形状 | 复制行为，去掉 Cargo / Tauri 版本断言 |
| `publish_immutable.py`、`publish-stable-manifest.py`、`verify_stable_manifest.py`、`check-tccli-compatibility.py` | 复制到本仓库 `scripts/`，发布时不依赖译栈工作区 |
| 上述三个 Python 包的锁定版本 | 发布 workflow 使用同一组版本 |
| COS 桶、地域、CDN 域名、CAM SecretId/SecretKey | 复用同一套云资源。Secret 由人写入本仓库 GitHub `production`，不进 git |
| `COS_PREFIX=lingostack` 和现有三条 CDN 回源规则 | 不复用、不改写。本应用使用独立前缀 `token-usage` |
| `TAURI_SIGNING_*` | 不复用。本应用单独生成 Minisign 密钥，保管方式与 ADR 0004 相同 |
| electron-updater | 不作为信任根。它默认只把 `latest.yml` 的哈希和安装包绑在一起，清单本身没有译栈这套内置公钥 |

本仓库现状：`package.json` 版本是 `0.0.0`，`pack:win` 使用 `--publish never`。`electron-builder.yml` 没有 publish 配置。`.trellis/spec/backend/packaging.md` 要求未签名包、禁止启动安装包，服务的是 C1，不是在线更新。设置弹窗的「应用行为」已有开机启动和扫描间隔（`src/renderer/features/usage-ledger/SettingsDialog.tsx:142-151`）。preload 还没有更新通道（`src/shared/contracts/desktop-api.ts:48-56`）。
