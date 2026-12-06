---
name: release
description: "发布 Token Usage Desktop 的稳定版。用户说发版、发布、打 tag、release、推 vX.Y.Z，或要求把当前 main 发到 stable / COS / CDN 时使用。只走 tag 触发的 Release workflow。不用于 pnpm pack:win、本地未签名包、或只讨论发版方案。"
---

# 发版

按 [docs/发版方案.md](../../../docs/发版方案.md) 执行。云配置与隔离手验以 [docs/在线更新-人工发布与验收.md](../../../docs/在线更新-人工发布与验收.md) 为准，日常发版不重做那些步骤。

用户在本轮明确说「发版」或给出版本号，才执行下面的写操作（改版本、提交、推 main、推 tag、批准 production）。只讨论方案时，停在说明，不打 tag。

## 版本

- 用户给了 `X.Y.Z` 或 `vX.Y.Z`：用这个号。
- 只说发版：读取 `package.json` 与 `git tag --list "v*" --sort=-v:refname` 的最新正式版，**patch +1**。
- 拒绝 `0.0.0` 和带预发布后缀的版本。

若 `package.json` 已是目标版本且该提交已在 `origin/main`，不要再提交一次。

## 步骤

在仓库根目录用 PowerShell。命令不要用 `&&` 连接。

1. 先写入 `release-notes/X.Y.Z.json`：`short` 用于应用内更新提示，`full` 用于 GitHub Release（见 `release-notes/README.md`），并与功能改动一起提交。目标版本与 `package.json` 不一致时，只改 `version` 字段。提交信息：`发布 vX.Y.Z。` 只暂存 `package.json` 与当版 `release-notes/X.Y.Z.json`（若尚未入库）。然后 `git push origin main`。未跟踪文件留在工作区，不要加进这次提交。
2. 等该 commit 的 `check` workflow 成功。可用 `gh run watch`。
3. 运行：

```powershell
powershell -NoProfile -File scripts/release-preflight.ps1 -Version X.Y.Z
```

退出码 `2` 表示 check 还在跑或还没有 run，继续等，不要打 tag。退出码非 0 则把原因告诉用户并停止。

4. 预检输出 `READY` 后：

```powershell
git tag vX.Y.Z
git push origin vX.Y.Z
```

不要 `git tag -f`，不要 `--force` 推 tag，除非用户本轮明确要求重发同一版本，且 COS 上该版本前缀已经清空。

5. 找到新的 Release run（workflow `release.yml`）。查询 pending deployments，对返回的 environment id 批准：

```powershell
gh api repos/phoben/token-usage-desktop/actions/runs/<RUN_ID>/pending_deployments
```

批准体使用 `environment_ids`、`state=approved`、简短 comment。不要在命令或回复里打印任何 secret。

6. `gh run watch <RUN_ID> -R phoben/token-usage-desktop --exit-status`。
7. 请求 `https://lsupdates.yugasoft.cn/token-usage/channels/stable/latest.json`，确认 `version`；核对 [GitHub Releases](https://github.com/phoben/token-usage-desktop/releases) 上同版本是否已有 `.exe` 与 `.exe.sig`（手动下载镜像，非应用内更新源）。
8. 用中文回复：版本、run URL、`latest.json` 是否已是该版本、GitHub Release 是否已有附件、workflow 是否全绿。界面无变化，写明截图不适用。

## 失败时

- 安装包上传或 CDN 验签失败：停止。不要手改 COS，不要为了重试去覆盖 stable。
- 仅最后一步 `PurgePathCache` 失败，且 `latest.json` 已是新版本：说明产物已发布、刷新缓存未成功，请用户决定要不要修 workflow 后再发下一版。不要删除 tag 重发同一安装包。
- 预检发现 tag 已存在：停止，并说明应发下一个版本。

## 不要做

- 不要跑 `pnpm pack:win` 当作发布。
- 不要修改 `lingostack/` 前缀或译栈 CDN 规则。
- 不要把私钥、COS Secret 写入仓库、日志或回复。
- 不要在用户没要求时做隔离安装手验。
