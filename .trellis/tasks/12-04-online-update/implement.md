# 在线更新实施计划

指针保持 C1。下列切片已完成代码落地；生产密钥、CDN/CAM 扩展与隔离安装版手验仍按第 7 节执行。

## 0. 开工读取

- `.trellis/spec/shared/index.md`
- `.trellis/spec/backend/index.md`、`packaging.md`
- `.trellis/spec/frontend/index.md`、`ipc-electron.md`、`components.md`
- 本任务 `prd.md`、`design.md`、`research/lingostack-updater.md`
- 译栈 `verify-updater-signature.rs` 的夹具和 `publish_immutable.py` 的分支

不读取、不打印任何 Secret。

## 1. 验签

公开边界：给定公钥文本、安装包字节和签名文本，返回通过或失败。

- 输入：译栈测试里的 Base64 公钥、签名和字节 `test`。
- 预期：原文通过；改字节失败；改 trusted comment 签名失败；非法 Base64 失败。
- Mock：无网络、无文件密钥。
- 测试：`src/main/services/update/verify-signature.test.ts`，命令 `pnpm test`。
- 回退：删掉该目录即可，没有迁移。

## 2. 清单与地址

公开边界：解析清单，决定是否相对当前版本提供更新。

- 输入：高于、等于、低于当前版本；预发布后缀；错误主机；HTTP；签名为空；平台缺失。
- 预期：只有更高的 `windows-x86_64` 且 URL 落在 `lsupdates.yugasoft.cn/token-usage/releases/<同一版本>/windows-x86_64/*.exe` 时返回可用更新。
- Mock：直接传入 JSON 字符串。
- 测试：`src/main/services/update/manifest.test.ts`。

## 3. 状态机与 IPC

公开边界：`update:check`、`update:install`、`update:state`。渲染进程不能传 URL。

- 输入：自动失败、手动失败、已是最新、可用、重复调用、下载失败后再安装、验签失败。
- 预期：与 PRD AC2–AC5 一致。自动失败没有错误文案。验签失败不调用安装器。并发调用共用一个任务。
- Mock：清单 HTTP、下载流和安装器启动都换成测试替身。替身记录是否被调用。
- 测试：主进程单测。非法 IPC 载荷被拒绝。
- 开发进程和空公钥不调用 HTTP 替身。

主进程定时器只在打包且公钥存在时启动。

## 4. 设置入口

公开边界：设置 → 应用行为。

- 输入：空闲、检查中、已是最新、可用、下载中、三类失败。
- 预期：未点击确认前不调用安装。可用时 Modal 显示版本和纯文本说明。账本区域不被这行挡住。
- 测试：能抽出的文案和状态判断放 `src/renderer/features/usage-ledger/` 单测。完整点击留到运行窗口。
- 证据：实施完成时附实际窗口截图，至少包含手动检查结果和发现更新的确认框。只改主进程的切片写明截图不适用。

## 5. 发布脚本与 workflow 静态检查

把译栈四个 Python 脚本和清单生成器的行为复制到 `scripts/`，改成 `token-usage` 前缀和本仓库版本来源。不引用 `E:\Develop\LingoStack`。

- 输入：本地假 COS 客户端上的缺失、相同、不同、探测失败、412 后相同、412 后不同；错误前缀；损坏的 Windows 路径。
- 预期：相同才复用；不同和不确定状态非零退出；前缀不是 `token-usage` 时在创建客户端之前失败；不把 ETag 当哈希。
- 测试：`node --test` 或现有 `pnpm test` 能覆盖的脚本测试；Python 用仓库里已有的方式运行。没有 Python 测试运行器时，在实施记录里写明实际命令，不把没跑的检查记成通过。
- workflow 文本测试：锁定三个 PyPI 版本，拒绝 `tencentcloud-cli`，拒绝把 stable 上传写成 `python -c`，拒绝前缀 `lingostack`。
- `pnpm pack:win` 仍是 `--publish never`。

不在这片访问真实 COS。

## 6. 文档

- `docs/PRIVACY.md` 写明：更新检查只下载公开清单和安装包，不上传用量。
- `docs/PRD.md` 的 US-08 已在方案阶段写入；实施若改了可观察行为，再改验收句。
- `.trellis/spec/backend/packaging.md` 增加更新包入口，保留 C1 未签名包的禁启动规则。
- 蓝图 D7 在真正开工时才改为进行中。本文件批准前不改指针。

## 7. 生产发布前的人工项

这些不在编码切片里完成，第一次声称「更新已上线」之前必须有证据。逐步操作、命令与截图清单见 **`docs/在线更新-人工发布与验收.md`**。

- 单独生成 Minisign 密钥，私钥和口令进入本仓库 `production` 和离线备份。记录公钥指纹和恢复演练日期，记录本身不进 git。
- CAM 增加 `token-usage/*` 的 Head、Get、Put。CDN 只增加 `/token-usage/*` 回源。译栈三条规则的公开 URL 仍指向原来的对象。
- 从一份更旧的隔离安装版完成：发现、确认、下载、安装、重启、原账本仍在。隔离目录不得是机主正在使用的正式用户数据目录。
- 坏清单演练可以在测试前缀或演练版本上做；不得覆盖 `lingostack/channels/stable/latest.json`。

## 风险回退点

- 验签夹具不通过：停止后续切片，不换弱校验。
- electron-builder NSIS 没有与译栈相同的安装参数：改用模板支持的参数，并改写 AC6 的可观察安装界面，不假装已经 passive。
- 真实桶权限不足：发布 workflow 失败即可，客户端旧版本继续可用。不得临时改用译栈前缀完成上传。
