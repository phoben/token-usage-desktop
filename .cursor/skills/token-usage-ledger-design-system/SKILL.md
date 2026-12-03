---
name: token-usage-ledger-design-system
description: 用量账本与本机 AI 工具 Token 账本的桌面界面设计包；需要设计筛选、项目账本、待归属、主题或数据来源状态时使用。
user-invocable: true
---

# 用量账本设计系统

## What is inside

`DESIGN.md` 是规则源；`colors_and_type.css` 是 tokens；`preview/` 是按主题分开的审阅卡片；`ui_kits/app/` 是可操作应用套件；`source_examples/` 保留完整原始 HTML；`assets/` 保留源项目图标。

## Source Context

源项目为用量账本，目标是核对本机 Codex、Claude Code 等工具按项目、工作区与模型归属的 Token 用量。先读 `context/source-context.md` 与 `context/provenance.md` 核对 source evidence；原型数据是演示值，真实 Electron renderer 尚未落地。

## When to use this skill

设计或修改桌面 interfaces：项目侧栏、日期和工具筛选、四项用量指标、层级账本、待归属处理、主题切换、来源与空状态时使用。

## How to use

1. 读 `DESIGN.md`、`colors_and_type.css`，选 `preview/manifest.md` 中对应卡片核对视觉。
2. 从 `ui_kits/app/index.html` 与 `components/` 复用结构和交互，从 `assets/` 直接引用真实图标。
3. 保留当前范围、演示或真实来源、缓存归属与缺失数据的文字说明。
4. 检查深浅主题、键盘焦点、窄屏、展开、弹窗和空结果；需要追溯时看 `source_examples/`。

## Design System Highlights

近黑窗口框架、炭黑内容面、细分隔线；品牌珊瑚红少量使用，亮蓝标识总量与焦点。Inter 为界面文字，JetBrains Mono 为数字；8px 控件、10px 面板、12px 弹窗；四项指标和右对齐账本构成核心 layout、color、typography 与 spacing 关系。
