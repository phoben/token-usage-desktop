# PR 合并冲突处理工作流

用于恢复已有 PR 的评审。处理人核对源分支和目标分支各自要保留的行为，在 PR 源分支上解决冲突，验证后更新原 PR。

## 适用场景

平台报告分支冲突，或基于 PR 当前两端提交能复现合并冲突时使用。仅有 CI 失败、缺少评审或平台正在计算时，报告对应状态。已有 Task 可从原流程引用本文步骤，沿用原绑定和交付授权。已归档的 Task 携带档案和原 PR 分支续办。新任务可在批准建任务时选择本变体。

## Phase Index

| 阶段 | 步骤 | 完成凭据 |
|---|---|---|
| Plan | 1.1 定位冲突 → 1.2 确定处理方案 | 双方版本、行为取舍、验证场景、已批准动作 |
| Execute | 2.1 解决冲突 → 2.2 复核合并结果 | 无未解决项，双方行为及交互已核验 |
| Finish | 3.1 更新原 PR | 原 PR 最新提交、冲突状态、CI 状态及适用的来源反馈 |

### 角色与模型

| 步骤 | 执行者 | 型号与推理强度 |
|---|---|---|
| 1.1 | 主会话核对 PR，需要追溯多处改动时派发 trellis-research | 调研子代理 gpt-6.2-sol / low |
| 1.2 | 主会话 | gpt-6.2-astra / medium |
| 2.1 | trellis-implement | gpt-6.2-sol / medium |
| 2.2 | trellis-check | gpt-6.2-astra / medium |
| 3.1 | 主会话 | 沿用当前模型 |

执行优先级为本轮明确指定、任务已批准覆盖、本表。进入 1.2 前核实宿主实际型号和强度；不符或无法核实时，请用户切换或确认覆盖。无法使用指定型号时只暂停对应步骤。执行细则见[模型指定与原生注入指南](../spec/guides/subagent-model-guidelines.md)。

[Claude Code]
### Claude Code 阶段模型配置

本变体在 Claude Code 使用自己的模型表。1.1 仅在需要子代理追溯改动时派发，3.1 仍由主会话负责交付。

| 步骤 | 执行者 | Claude 模型 | 强度 |
| --- | --- | --- | --- |
| 1.1 | trellis-research | sonnet | low |
| 1.2 | 主会话 | sonnet | medium |
| 2.1 | trellis-implement | sonnet | medium |
| 2.2 | trellis-check | sonnet | high |

按 Claude 项目的 workflow-dispatch-check 技能核对模型、原生角色和实际执行回执。上方 GPT 型号表仍用于现有 Codex 路由。
[/Claude Code]

[codex-sub-agent, Claude Code, Cursor, OpenCode]
派发使用原生角色、明确任务或档案路径及对应上下文，核对实际注入。实施者与检查者各自读取原始依据并返回证据。提交、推送、Issue 写入和归档由主会话处理。
[/codex-sub-agent, Claude Code, Cursor, OpenCode]

[codex-inline, Kilo, Antigravity, Devin, DeepSeek Harness]
inline 由主会话按 trellis-before-dev 实施，再按 trellis-check 单独复核，注明复核方式；阶段模型差异按已确认安排执行。
[/codex-inline, Kilo, Antigravity, Devin, DeepSeek Harness]

其他宿主按实际派发模式使用上述原生角色或同名检查技能。恢复时读取对应步骤详情，按当前 PR 两端及最近有效证据定位。

[workflow-state:no_task]
<!-- ISSUE-ENTRY:START -->
<!-- managed-sha256:e1a8f9b9bc85c7da07fc13c5528883b33a0ca45121d438749949539ef1cf5457 -->
Issue 前置处理优先于通用建任务询问：收到明确 #编号、Issue 链接或前置请求时，先用 issue-triage 核实来源及关联任务，动态发现 workflow，只读首个一级标题导语与首个二级章节，按授权同步有据标签，展示清单与推荐。没有任务时，用户选择采用流程并创建 Task 进入规划可合并批准；未选择不建任务。已有独立活动任务时建议 worktree 隔离；真实子项经批准才维护两侧关系，不抢切会话指针。前置处理不自动授权实施。
<!-- ISSUE-ENTRY:END -->
从 PR 或 Issue 核实来源与原任务。归档续办按档案进入 1.1 或 3.1；新建任务先取得同意。
[/workflow-state:no_task]

[workflow-state:task_error]
<!-- ISSUE-ENTRY:START -->
<!-- managed-sha256:46c62e4f8932e16ea94d8a1c0593716034372877d1bef958ce1ef2ee268110b5 -->
收到新的 Issue 先核对当前 Task 来源：异源只做获准前置处理，独立事项建议 worktree，真实子项需批准，不自动切换、创建或实施；同源沿原合同。
<!-- ISSUE-ENTRY:END -->
核实当前任务记录和归属，保留现有指针；可先做只读 PR 核验。
[/workflow-state:task_error]

[workflow-state:planning]
<!-- ISSUE-ENTRY:START -->
<!-- managed-sha256:46c62e4f8932e16ea94d8a1c0593716034372877d1bef958ce1ef2ee268110b5 -->
收到新的 Issue 先核对当前 Task 来源：异源只做获准前置处理，独立事项建议 worktree，真实子项需批准，不自动切换、创建或实施；同源沿原合同。
<!-- ISSUE-ENTRY:END -->
按 1.1、1.2 明确双方意图、验证及授权。核实模型和上下文后按批准方案启动。
[/workflow-state:planning]

[workflow-state:planning-inline]
<!-- ISSUE-ENTRY:START -->
<!-- managed-sha256:46c62e4f8932e16ea94d8a1c0593716034372877d1bef958ce1ef2ee268110b5 -->
收到新的 Issue 先核对当前 Task 来源：异源只做获准前置处理，独立事项建议 worktree，真实子项需批准，不自动切换、创建或实施；同源沿原合同。
<!-- ISSUE-ENTRY:END -->
按 1.1、1.2 核实双方意图、模型安排和最新批准，inline 由主会话执行。
[/workflow-state:planning-inline]

[workflow-state:in_progress]
<!-- ISSUE-ENTRY:START -->
<!-- managed-sha256:46c62e4f8932e16ea94d8a1c0593716034372877d1bef958ce1ef2ee268110b5 -->
收到新的 Issue 先核对当前 Task 来源：异源只做获准前置处理，独立事项建议 worktree，真实子项需批准，不自动切换、创建或实施；同源沿原合同。
<!-- ISSUE-ENTRY:END -->
按 2.1 派发实施、2.2 派发独立检查；通过后由主会话按 3.1 更新原 PR。
[/workflow-state:in_progress]

[workflow-state:in_progress-inline]
<!-- ISSUE-ENTRY:START -->
<!-- managed-sha256:46c62e4f8932e16ea94d8a1c0593716034372877d1bef958ce1ef2ee268110b5 -->
收到新的 Issue 先核对当前 Task 来源：异源只做获准前置处理，独立事项建议 worktree，真实子项需批准，不自动切换、创建或实施；同源沿原合同。
<!-- ISSUE-ENTRY:END -->
主会话按 2.1 实施并按 2.2 单独检查，记录复核方式，通过后按 3.1 交付。
[/workflow-state:in_progress-inline]

[workflow-state:completed]
<!-- ISSUE-ENTRY:START -->
<!-- managed-sha256:46c62e4f8932e16ea94d8a1c0593716034372877d1bef958ce1ef2ee268110b5 -->
收到新的 Issue 先核对当前 Task 来源：异源只做获准前置处理，独立事项建议 worktree，真实子项需批准，不自动切换、创建或实施；同源沿原合同。
<!-- ISSUE-ENTRY:END -->
以档案、原分支和 PR 最新版本定位 3.1。版本已变化时复走受影响步骤，保留既有归档。
[/workflow-state:completed]

## Phase 1: Plan

#### 1.1 定位冲突

核实原 PR 仍开放，记录仓库、PR 号、源仓库及分支与 HEAD、目标仓库及分支与 HEAD。取两端共同祖先，对照各自提交、改动、测试和 PR 说明。平台状态未知时重新查询，必要时用两端确切版本做隔离试合并。确认没有冲突便报告实际阻塞并结束。

Issue 编号入口先走 issue-triage，读取正文、全部分页评论和活动，按稳定来源查活动及归档 Task。PR 入口先核实平台关联，再核对 Task 来源。来源同步只用于已核实且 `meta.source_kind=github_issue` 的任务；仓库、编号及 URL 均须匹配。无来源时在会话反馈。异源任务保留原指针。详见 [Issue 生命周期](../spec/guides/github-issue-lifecycle.md)及[项目合同](../../.github/issue-management.json)。

#### 1.2 确定处理方案

把双方要保留的行为、受影响的调用和验证场景记入原任务工件。明确工作区归属及本轮是否含提交、推送、Issue 评论或标签。两边规则互斥时，用同一业务案例说明各自结果，请负责人裁决，受影响部分等决定后再改。

Issue 维持一个有据阶段。已进入 PR 评审的需求遇到普通冲突时保留原阶段；确需业务裁决时，按合同与授权在原 Issue 说明待决问题、添加相应阻塞，裁决后仅移除已解除的阻塞。主会话按授权反馈实质方案变化，普通续交付沿用已批准的规划反馈。

新建 Task 时按 trellis-brainstorm 收敛 PRD，复杂任务补设计和实施计划。子代理模式准备真实 implement/check 上下文并验证。最新方案获批后才启动规划中的任务。已有或归档任务从受影响步骤接续。

## Phase 2: Execute

#### 2.1 解决冲突

在已核实的 PR 源分支或隔离工作区操作。先核对状态、暂存区及已有合并操作的归属。默认把已核实的目标提交 merge 到源分支，停在提交前供检查。保留他人改动；需要隔离时按已有授权使用工作区。rebase 或强推需单独明确批准。

逐处对照共同祖先和两侧改动处理冲突，也检查自动合并的调用、配置和测试。逐路径暂存解决结果，核对整个待提交合并树及双方父提交。发现新的业务分歧回 1.2。

#### 2.2 复核合并结果

检查者从原始两端重建预期，核对合并树相对双方的差异，确认 `git ls-files -u` 为空、改动中无遗留冲突标记。分别验证源分支行为、目标分支行为及两者相互影响的场景。文档冲突检查双方有效内容和引用。记录版本、实际用例与结果；失败回 2.1，业务预期变化回 1.2。

例如，源分支要求复核后才能放行，目标分支防止重试重复扣库存。分别检查未复核单据被拦截、已复核单据可放行，再用部分失败的已复核单据重试，核对只有失败项被处理。

## Phase 3: Finish

#### 3.1 更新原 PR

1. 主会话核对合并父提交、待提交内容和授权，按范围提交。推送前重新查询原 PR 两端；源分支前移先纳入他人提交，目标前移重新判断冲突，回 2.1、2.2 复验受影响部分。若 PR 已关闭、改目标或来源身份变化，重新确认适用范围。
2. 按授权正常推送到原 PR 的源仓库和分支。推送被拒绝时重读远端再处理。仅获准本地处理时，报告本地提交或工作区状态及尚待完成的远端步骤。
3. 回读同一 PR，核对最新源 HEAD 与已验证提交一致、目标仍对应本轮验证版本、平台已确认冲突解除。平台计算中标为待确认并重查；版本变化返回对应步骤。分别报告冲突状态、当前提交的 CI 和评审状态。
4. 有来源时按授权在原 Issue 汇总双方保留的行为、组合验证、PR 版本和下一位处理人。写前复读、写后核对；超时先查结果，再补缺项。评审继续时保留有据阶段和其他阻塞。归档、日志按任务已有授权执行，归档过的任务不再次归档。最终合并、发布及关闭来源项遵循原交付流程和各自授权。
