# 回填进度条幅

## 边界

进度在账本线程里根据已列出的会话文件和检查点计算，经 `scan:backfill` 推到渲染进程。条幅只读这份快照。报表查询仍走现有 `report.query`。

## 契约

`BackfillProgress`：

- `waveId`：解析器版本的十进制字符串。
- `tools[]`：`toolId`、`displayName`、`iconKey`、今日与较早记录的 `indexed` / `total`。
- 不含路径。不可读、没有文件的来源不进入 `tools`。
- 排除目录下的文件两侧都不计数。
- 今日 / 较早记录按文件修改时间落到统计日，与 `orderSessionFiles` 相同。
- 已索引：检查点完整，且大小、修改时间、解析器版本都匹配。

渲染端 `presentBackfillBanner` 决定是否显示。收起记在 `localStorage` 键 `ledger-backfill-banner-dismissed`，值是 `waveId`。没有待处理文件时清掉这个键。

## 推送

- 每轮扫描开始和结束各推一次进度。
- 成功写入文件后，进度最多每 300ms 再推一次，账本刷新最多每 2 秒一次。
- 整轮结束若本轮写过，再保证一次 `scan:updated`。
- 进度回调不携带路径。快照由运行时用正式适配器、检查点和当前排除目录现算，避免 `session-scan` 与进度模块循环引用。

## 界面

条幅放在主栏标题和五项指标之间。Ant Design 的文字按钮负责「收起」，Tailwind 负责布局。淡出 200ms；`prefers-reduced-motion: reduce` 时不动画。
