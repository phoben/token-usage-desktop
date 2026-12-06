# 发版更新日志

每个稳定版在打 tag 前必须有同版本号的 `X.Y.Z.json`：

- `short`：写入 CDN `latest.json` 的 `notes`，用于应用内更新提示（一两句话）。
- `full`：写入 GitHub Release 正文（Markdown，可分节列举变更）。

发版 workflow 与 `scripts/release-preflight.ps1` 会校验文件存在且字段非空。
