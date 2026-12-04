# C1 技术边界

安装包只从已提交的源码生成。工作区不干净时，不把 `release/` 里的文件当作质量岗候选。

`electron-builder.yml` 不配置证书。环境里没有 `CSC_LINK`、`WIN_CSC_LINK`、`CSC_KEY_PASSWORD`、`CSC_NAME`。未签名包可以本地生成，但不能写成已签名发布。

验证安装包时使用单独的用户数据目录，不打开所有者正在使用的账本，也不修改系统登录项。打包产物的 `app.isPackaged` 为真，不会自动加上 `-dev` 后缀，因此不能靠直接双击安装包来做隔离。

`npmRebuild: false` 意味着打包不会为 Electron 重编译原生模块。质量岗已两次从该 NSIS 解出 x64 程序并加载包内 SQLite，3 项迁移通过。这不等于已经在现用宿主上安装，也不证明构建可重现。
