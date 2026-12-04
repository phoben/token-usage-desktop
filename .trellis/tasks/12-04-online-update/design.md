# 在线更新设计

蓝图 D7。验证方法对齐译栈，运行时留在 Electron 主进程。

## 边界

```text
设置弹窗
  → preload 显式方法（状态、手动检查、确认安装）
  → 主进程更新服务
       读内置公钥和当前版本
       GET 固定 stable 清单
       比较 SemVer
       用户确认后下载 exe
       Minisign 验签
       通过后启动安装器并退出
  → 腾讯云 CDN https://lsupdates.yugasoft.cn/token-usage/...
       源站是译栈已经在用的私有 COS 桶
```

渲染进程不拿到清单原文、签名、临时路径或云凭证。主进程错误只返回 `check`、`download`、`install`、`rejected` 四种代码。响应正文、URL 和代理信息不得进入界面或应用日志。

开发进程（`!app.isPackaged`）和公钥为空的包直接保持禁用。禁用时三个 IPC 都返回空闲状态，不发网络请求。

## 客户端验签

新建 `src/main/services/update/`，纯函数与网络、安装器分离，便于单测。

验签步骤与 `E:\Develop\LingoStack\src-tauri\src\bin\verify-updater-signature.rs:12-26` 一致：

1. 用标准 Base64 解开内置公钥和清单里的签名，得到 Minisign 文本。
2. 解析公钥记录和签名记录。
3. 用公钥验证安装包字节。
4. 同时验证 trusted comment 上的全局签名，对应 `verify(..., true)`。

实现优先使用 Node 22 自带的 `node:crypto` Ed25519。必须先跑通译栈那组夹具（原文、改字节、改签名、畸形材料）。夹具不能通过时，停止改用更弱的「只比 SHA-256」或「只验安装包、不验 trusted comment」。只有夹具证明内置 crypto 做不到时，才另选依赖，并在实施前单独确认。

公钥放在主进程模块，仓库里的默认值是空字符串。正式 workflow 在构建前把 `TOKEN_USAGE_UPDATER_PUBLIC_KEY` 写入该模块的生成副本，构建结束丢弃副本。公钥可以出现在安装包里。私钥、私钥口令和 COS Secret 不得出现在 Vite 环境变量、`VITE_*`、源码、日志或 artifact。

清单解析：

- `version` 为无预发布后缀的 SemVer，且大于 `app.getVersion()`。
- 只读 `platforms["windows-x86_64"]`。
- `url` 的协议、主机和路径前缀必须是设计的固定发布路径，版本段等于清单版本，文件名以 `.exe` 结尾。
- `signature` 为非空字符串。
- 不跟随跨主机重定向。响应过大或不是 JSON 时按检查失败处理。

下载写入 `app.getPath('temp')` 下的一次性目录，完成或失败都删掉验签未通过的文件。安装包不进用户数据目录，也不进账本库。

## 安装与数据

用户点击「立即更新」后才下载。验签通过后启动安装器并 `app.quit()`。安装器参数以 electron-builder 26.18.0 的 NSIS 模板为准，目标行为对齐译栈：显示短进度、安装完成后启动新版本、不由应用再调一次 relaunch。若该模板只有静默开关，就使用模板实际支持的开关，并在验收里记下用户看到的界面。不得把译栈的 `/P /UPDATE /R` 写死在未核对模板之前。

同一 `appId`（`local.token-usage.desktop`）的升级必须继续使用原用户数据目录。实现不得在更新路径里删除 `userData`。

状态机与译栈相同：idle、checking、available、downloading、installing、restarting、error。同一时刻只有一个任务。available 或带可用更新的 error 可以再次安装。自动失败回到 idle 且不报「已是最新」。手动失败停在 error。主进程在 `ready` 后做第一次检查，并用 24 小时定时器重复；已有 available 时不发下一次自动检查。托盘驻留时定时器仍在主进程里。

设置「应用行为」增加一行：左侧是当前版本和一句说明，右侧是检查或立即更新。发现更新时用现有 Modal 显示版本、发布时间和纯文本说明，按钮是「稍后」和「立即更新」。下载中 Modal 显示进度；总长度未知时只显示「正在下载」。不新增关于页，不加新的提示组件库。

IPC 加在现有 `DesktopApi`，通道名使用 `update:*`，由 `src/main/ipc/` 做运行时校验。渲染进程不能传入 URL、版本或文件路径。

## 发布资源

复用译栈生产环境里的桶、地域、CDN 域名和 CAM 身份。本仓库另建 GitHub `production` 环境，由维护者把同一对 `COS_SECRET_ID` / `COS_SECRET_KEY` 写入本仓库，不从译栈仓库拷文件，也不把值写进 git。

本应用变量：

| 名称 | 值 |
| --- | --- |
| `COS_BUCKET` | 与译栈相同的完整桶名 |
| `COS_REGION` | 与译栈相同 |
| `CDN_DOMAIN` | `lsupdates.yugasoft.cn` |
| `COS_PREFIX` | `token-usage` |

对象：

```text
token-usage/releases/<version>/windows-x86_64/<installer>.exe
token-usage/releases/<version>/windows-x86_64/<installer>.exe.sig
token-usage/manifests/<version>/latest.json
token-usage/channels/stable/latest.json
```

公开地址是 `https://lsupdates.yugasoft.cn/` 加上上述 key。新增 CDN 规则只允许 `/token-usage/*` 回源到同名 key。译栈这三条保持不动：

```text
/releases/*  -> /lingostack/releases/$1
/manifests/* -> /lingostack/manifests/$1
/channels/*  -> /lingostack/channels/$1
```

CAM 需要在原有 `lingostack/*` 之外，增加 `token-usage/*` 的 Head、Get、Put。仍然没有删除和桶管理。`PurgePathCache` 继续只刷本应用的 stable URL。这项控制台变更不在代码任务里执行，第一次生产发布前由云账号管理员完成。

稳定索引的缓存策略、不可变对象的 SHA-256 比较、`If-None-Match: *`、5 GB 单次 PUT、发布顺序和坏版本恢复，都按译栈合同执行。发布顺序里的 GitHub Release 只作为手动下载镜像。

workflow 在任何上传前拒绝：`COS_PREFIX` 不是 `token-usage`、key 不以 `token-usage/` 开头、域名不是 `lsupdates.yugasoft.cn`。拒绝发生在读取 COS 客户端之前。

签名使用官方 Minisign CLI 生成独立密钥，再把完整签名文件 Base64 编码成 `.exe.sig`，使清单字段与译栈客户端看到的格式相同。CI 再用 `minisign-verify==0.2.5` 按同一顺序复核 CDN 上下来的字节。Python 依赖锁定为 `cos-python-sdk-v5==1.9.44`、`tccli==3.0.1350.1`、`tencentcloud-sdk-python==3.0.1350`。

`pnpm pack:win` 保持 `--publish never`，继续服务 C1 的未签名包。在线更新安装包只由带 `production` 批准的 release workflow 构建。`.trellis/spec/backend/packaging.md` 的「不要签名、不要启动」仍然约束 C1 验收包；实施时另写一节，说明更新包的构建入口，而不是放宽 C1。

版本 `0.0.0` 不得写入 stable。第一次可更新发布使用高于已安装版本的正式 SemVer，三处版本以 `package.json` 为准。当前没有 Cargo 或 Tauri 配置需要同步。

## 兼容与回退

已安装的旧包没有检查更新的代码，不会突然开始联网。新包在公钥缺失、断网和验签失败时保持旧版本可继续使用。

误发 stable 时，用 COS 版本控制恢复上一份 `token-usage/channels/stable/latest.json`，只刷新对应 CDN 路径，再发更高版本。已升级且无法启动的用户从 GitHub Release 手动重装。不自动降级，避免账本迁移向后不兼容。

密钥轮换：先发一把由旧私钥签名、内置新公钥的版本。旧私钥丢失或泄露时停止自动发布，已安装客户端改走手动重装。

## 取舍

主进程自管下载和验签，是为了沿用译栈的内置公钥，而不是为了引入第二套更新库。复制发布脚本，是为了让本仓库的发布不依赖译栈工作区路径。独立前缀和独立签名密钥，是为了译栈客户端不会接受本应用的安装包，本应用的发布凭证也不会覆盖译栈的 stable 对象。
