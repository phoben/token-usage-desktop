# 用量账本应用界面套件

## Structure

- `index.html`：组合后的桌面窗口、项目侧栏、筛选、指标、账本、归属与设置弹窗。
- `components/app.css`：从完整源原型提取的组件与布局样式。
- `components/app.js`：从完整源原型提取的筛选、展开、归属、主题、复制与反馈交互。
- `components/App.js`：组合界面增强模块；加载 `components/Sidebar.js`。
- `components/Sidebar.js`：项目导航的 Home／End 键盘定位。
- `../../colors_and_type.css`：共用视觉令牌；图标在 `../../assets/`。

## Usage

直接打开 `index.html`，先选项目与日期，再展开项目／工作区／工具查看模型，按需打开待归属管理；主题按钮循环深色、浅色、自动。新界面可 copy 相应语义结构、compose 组件文件，再根据真实数据接口替换演示数组。保持缓存为输入子集、归属不改总量、未知历史不写零。

## Design Notes

source 视觉依据是 `../../source_examples/token-usage-ledger-original.html` 与根目录截图；组件文件保存原始 layout、colors 和交互实现。App 对应主界面，Sidebar 对应项目导航；PreviewCard 对应 `../../preview/` 下的独立审阅卡片。此套件用演示数据运行，不表示 Electron 已连接本机日志。完整规则见 `../../DESIGN.md`，审阅入口见 `../../preview/manifest.md`。
