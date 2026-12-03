# 用量账本设计系统 · Claude Design 复用包

## Product Overview

用量账本是本机 AI 工具 Token 用量的桌面账本原型。这个 desktop app supports 按项目、工作区、工具和模型追溯用量。主要界面有项目侧栏、日期／工具／模型筛选、四项用量指标、可逐层展开的项目账本、待归属管理、主题切换和来源状态。示例数值为演示数据；当前 Electron renderer 仍为空容器。它帮助用户核对数据口径与来源完整性，界面设计重点是密集信息的可读性。

## Source Context

`context/source-context.md` 记录 source 项目与复制清单；`context/provenance.md` 说明 evidence：截图、代码、图标和未取得的资源。原始产物 `token-usage-ledger.html`、`token-usage-*-check.png` 与 `PixPin_*.png` 留在根目录；`source_examples/token-usage-ledger-original.html` 保留完整可运行源码镜像。

## Package Contents

- `DESIGN.md`：视觉、布局、组件、动效、文案和反例的规则源。
- `colors_and_type.css`：深浅主题的色彩、字体、间距与圆角令牌。
- `SKILL.md`：面向后续设计任务的调用与复用流程。
- `preview/`：七张聚焦审阅卡片；完整清单见下方。
- `assets/`：preserved 源应用图标、Codex 与 Claude Code 图标，均为原始 SVG。
- `source_examples/`：完整 HTML 原型源码和应用图标镜像。
- `ui_kits/app/`：由 `index.html` 加载 `components/app.css`、`components/app.js`、`components/App.js` 和 `components/Sidebar.js` 的可交互应用界面。

源证据未提供字体二进制、运行时托盘图标或构建产物，因此没有 `fonts/`、`build/`；使用系统字体回退。若后续取得这些原件，应按原文件名加入并更新资源预览。

## Preview Manifest

- [`preview/colors-primary.html`](preview/colors-primary.html)：检查深浅表面、文本层级与状态色；依据：源 HTML 的颜色令牌。
- [`preview/typography-specimens.html`](preview/typography-specimens.html)：检查标题、正文与等宽 Token 数；依据：源原型的文字与数字。
- [`preview/spacing-tokens.html`](preview/spacing-tokens.html)：检查页面与控件的 4px 节奏；依据：源原型的间距取值。
- [`preview/radius-shadows.html`](preview/radius-shadows.html)：检查控件、面板和浮层层级；依据：源原型的圆角与弹窗。
- [`preview/components-buttons.html`](preview/components-buttons.html)：检查筛选、按钮、指标与状态反馈；依据：源原型的控件结构。
- [`preview/brand-assets.html`](preview/brand-assets.html)：检查源应用与工具图标；依据：assets 中的原始 SVG。
- [`preview/applied-surfaces.html`](preview/applied-surfaces.html)：查看完整交互账本及原始截图；依据：完整 HTML 与多轮截图。

## Review Workflow

Review 时先 open 颜色、字体和间距卡片，再看组件与品牌资源，最后打开应用界面卡片进入 `ui_kits/app/index.html` 操作筛选、展开、待归属与主题。Reuse 时新页面先 load `colors_and_type.css`，从套件抽取相应结构和状态，保持演示数据标注与来源边界。交付前对照 `DESIGN.md` 检查深浅模式、窄屏、焦点、空结果和数字口径。
