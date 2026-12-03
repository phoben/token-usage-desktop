---
name: token-usage-ledger-design-system
description: 为用量账本或同类本机 Token 用量桌面界面设计页面、组件或状态时使用；涵盖账本、筛选、待归属、主题与来源说明。
---

# 用量账本界面设计

1. 先读 `DESIGN.md` 与 `colors_and_type.css`，沿用已有色彩、排版、间距和组件规则。
2. 查阅 `preview/manifest.md` 对应卡片；实现账本或交互时从 `ui_kits/app/index.html` 及 `examples/token-usage-ledger.html` 复用。
3. 涉及图标时直接使用 `assets/` 中的源资源；涉及数值时核对输入、输出、缓存和总量关系，并区分演示与真实来源。
4. 完成后检查窄屏、键盘焦点、展开状态、主题、空结果、弹窗与来源说明；达到可独立操作且内容不溢出的状态。

来源与缺口见 `context/provenance.md`。
