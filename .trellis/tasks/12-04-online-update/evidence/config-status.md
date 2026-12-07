# D7 生产配置进度

更新时间：2026-12-05 18:00（UTC+8）

## 已完成（本机 / GitHub）

| 项 | 状态 | 备注 |
| --- | --- | --- |
| Minisign 密钥对 | ✅ | `%LOCALAPPDATA%\token-usage-updater-keys\`（不进 git） |
| GitHub `production` 环境 | ✅ | Required reviewer: `phoben` |
| `TOKEN_USAGE_UPDATER_*` Secrets | ✅ | 三件套 |
| `COS_SECRET_ID` / `COS_SECRET_KEY` | ✅ | `lingostack-release-bot` 密钥 |
| `COS_BUCKET` / `COS_REGION` / `COS_PREFIX` / `CDN_DOMAIN` | ✅ | Variables 齐全 |
| Release workflow 构建/签名/发布 | ✅ | Run `47455851770`：exe/sig/manifest 已上传，CDN 验签通过 |

## 已完成（腾讯云）

| 项 | 状态 | 备注 |
| --- | --- | --- |
| CAM `LingoStackUpdaterCosPublish` | ✅ | `resource` 含 `lingostack/*` + `token-usage/*` |
| CDN HTTPS 证书 | ✅ | `ct5KrETA`，到期约 2027-03-05 |
| COS `v1.0.0` 产物 | ✅ | 清空后重发 Run `47455851770` |

## 公网验收（2026-12-05）

| URL | HTTP | 说明 |
| --- | --- | --- |
| `…/token-usage/channels/stable/latest.json` | 200 | version `1.0.1` |
| `…/token-usage/releases/1.0.0/windows-x86_64/Token Usage Setup 1.0.0.exe` | 200 | 安装包可下载 |
| CI「CDN 下载 + Minisign 验签」 | ✅ | Run `47455851770` 步骤 12 通过 |

## 已知缺口

| 项 | 状态 | 处理 |
| --- | --- | --- |
| Workflow 末步 `tccli PurgePathCache` | ⚠️ 红 | Run `47455851770`：`secretId is invalid`（tccli 未读 `COS_SECRET_*`） |
| 修复 | 📝 本地已改 | `release.yml` 增加 `TENCENTCLOUD_SECRET_ID/KEY` ← `COS_SECRET_*`；**需 commit 推送后**下次 tag 才会绿 |
| CAM CDN 刷新权限 | ❓ 未单独验证 | 若下次仍失败，在 `LingoStackUpdaterCosPublish` 补 `cdn:PurgePathCache` |

## 隔离更新验收（2026-12-05）

| 项 | 结果 |
| --- | --- |
| AC4 设置内在线更新已启用 | ✅ `settings-available-1.0.1-retry.png` |
| AC5 签名校验失败 UI（修复前） | ✅ `install-rejected-signature.png` |
| AC6 根因 | Electron 运行时 `crypto.createHash('blake2b512')` 不可用；Minisign `hashed` 签名验签失败，界面显示「安装包未通过签名校验」 |
| AC6 代码修复 | `verify-signature.ts` 改用 `@noble/hashes` 的 BLAKE2b-512；修复后本机 OTA 可完成 **125MB 下载 + 验签通过 + 拉起安装器** |
| AC6 账本对账 | 隔离目录 `ledger.sqlite` 升级前后均为 **39,731,200** 字节 |
| AC6 版本 | 安装后设置显示 **1.0.1**，`settings-version-1.0.1.png` |
| 生产缺口 | 已发布的 **1.0.0 / 1.0.1** 均含此 bug，须发 **1.0.2**（含 noble 依赖）；存量 1.0.0 用户需**手动重装**修复版后才能 OTA |

## 待做

1. **提交并推送** `verify-signature.ts` + `@noble/hashes` + `vite.main.config.ts`，发 **v1.0.2**
2. 用修复版 1.0.0（或 1.0.2）重装后重跑完整 OTA 至 1.0.2（当前 NSIS `/S` 在本机偶发退出码 `-1073740940`，但注册表与文件通常已写入）