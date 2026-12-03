蓝图: B9

# B9 Claude Code 后期对接

用和 Codex 相同的扩展架构接入 Claude Code。只新增适配器、注册项和合成样本。没有已授权的真实会话记录时，本任务不能标为完成。

## 字段口径

依据 Claude Code 官方说明：会话记录默认是 `~/.claude/projects/<项目>/<会话>.jsonl`。一次请求的用量在助手消息的 `usage` 上，字段是 `input_tokens`、`output_tokens`、`cache_read_input_tokens`、`cache_creation_input_tokens`。结果消息里的用量是同一段请求的汇总，不能再记一笔。

- 输入的未缓存部分取 `input_tokens`。
- 缓存命中取 `cache_read_input_tokens`。
- 缓存写入取 `cache_creation_input_tokens`。
- 输出来自 `output_tokens`。
- 缺字段时记为不支持，不补 0。数值非法或身份、时间缺失时记缺口，不入库。
- 同一 `message.id` 只保留最后一笔。再次扫描同一记录时不新增。
- 不读取正文、标题或目录，也不把目录当成仓库身份。

## 验收

- 合成 jsonl 能区分缓存、输入、输出，并证明汇总行和重扫不会重复记账。
- 第三来源发现失败时，Codex 与 Claude Code 的合成记录仍能刷新、查询和导出。故障来源不产生零用量。
- 真实样本对账单列阻塞。最小样本是一份已授权且可读的 Claude Code 会话记录，里面有输入、输出和缓存的数值用量。

## 不做

- 不调用本机 Claude 账号，不发起测试会话。
- 不把真实路径、正文或会话标识放进测试、日志或提交。
