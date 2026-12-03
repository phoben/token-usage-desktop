import test from "node:test";
import assert from "node:assert/strict";
import { checkContract, stagePlan, runSync } from "./issue-stage-sync.mjs";

const policy = {
    schema_version: 1,
    provider: "github",
    repository: { full_name: "phoben/aoy-erp", host: "github.com" },
    types: { feature: "Feature" },
    labels: {
        stage: { implement: "阶段:实施中", delivery: "阶段:交付中" },
        modules: { mdm: "模块:主数据" },
    },
    authority: {
        types: "automatic",
        labels: "automatic",
        comments: "automatic",
    },
};
const desired = {
    stage: "delivery",
    type: "feature",
    body: "本地验收通过，等待交付。",
    add: ["模块:主数据"],
};
function fixture() {
    const state = {
        actor: "owner",
        issue: {
            number: 204,
            state: "open",
            type: null,
            labels: [{ name: "第三方标签" }, { name: "阶段:实施中" }],
        },
        comments: [],
    };
    const api = {
        read: () => structuredClone(state),
        write(a) {
            if (a.kind === "type") state.issue.type = { name: a.type };
            if (a.kind === "label-add")
                state.issue.labels.push({ name: a.label });
            if (a.kind === "label-remove")
                state.issue.labels = state.issue.labels.filter(
                    (l) => l.name !== a.label,
                );
            if (a.kind === "comment-create")
                state.comments.push({
                    id: 1 + Math.max(0, ...state.comments.map((comment) => comment.id)),
                    user: { login: state.actor },
                    body: a.body,
                });
            if (a.kind === "comment-update")
                state.comments.find((c) => c.id === a.id).body = a.body;
        },
    };
    return { state, api };
}

test("发布回写保留原验收、更新同一评论、幂等且保留无关标签", () => {
    const contract = structuredClone(policy);
    Object.assign(contract.labels.stage, { release: "阶段:待发布", confirmation: "阶段:待确认" });
    const { state, api } = fixture();
    runSync(contract, desired, api, true);
    const original = state.comments[0].body;
    const merged = { ...desired, lifecycle: true, stage: "release", body: "已合入，等待发布" };
    runSync(contract, merged, api, true);
    const published = { ...merged, stage: "confirmation", body: "测试环境已发布，等待现场接受" };
    runSync(contract, published, api, true);
    assert.equal(state.comments.length, 1);
    assert.ok(state.comments[0].body.startsWith(original));
    assert.ok(!state.comments[0].body.includes(merged.body));
    assert.deepEqual(runSync(contract, published, api, true).applied, []);
    assert.deepEqual(state.issue.labels.map(item => item.name).sort(), ["第三方标签", "模块:主数据", "阶段:待确认"].sort());
});

test("工作树缺失新版映射时必须先检查默认分支，已审核的旧默认合同可以接续，后续变化再次拦截", () => {
    const revised = structuredClone(policy);
    revised.authority.labels = "confirm";
    const sha = "a".repeat(40);
    checkContract(policy, structuredClone(policy), sha);
    assert.throws(() => checkContract(policy, revised, sha), /默认分支不同/);
    const approved = { ...policy, approved_default_contract_blob: sha };
    checkContract(approved, revised, sha);
    assert.throws(() => checkContract(approved, { ...revised, types: { feature: "旧类型" } }, sha), /映射/);
    assert.throws(
        () => checkContract(approved, revised, "b".repeat(40)),
        /默认分支不同/,
    );
    assert.throws(
        () =>
            checkContract(
                approved,
                { ...revised, repository: { full_name: "other/repo" } },
                sha,
            ),
        /仓库身份/,
    );
});

test("只读回放、最小写入、并发保留他人标签及重跑幂等", () => {
    const { state, api } = fixture();
    assert.equal(runSync(policy, desired, api, false).pending.length, 5);
    assert.equal(state.comments.length, 0);
    const write = api.write;
    api.write = (a) => {
        write(a);
        if (a.kind === "type") state.issue.labels.push({ name: "他人刚加" });
    };
    assert.equal(runSync(policy, desired, api, true).applied.length, 5);
    assert.equal(state.issue.type.name, "Feature");
    assert.deepEqual(
        state.issue.labels.map((l) => l.name),
        ["第三方标签", "他人刚加", "阶段:交付中", "模块:主数据"],
    );
    assert.deepEqual(runSync(policy, desired, api, true).applied, []);
    assert.equal(state.comments.length, 1);
});

test("只维护本账号的精确阶段标记，不重写别人或历史阶段", () => {
    const { state, api } = fixture();
    state.comments = [
        {
            user: { login: "other" },
            id: 2,
            body: "<!-- issue-workflow:204:delivery -->\n其他人留言",
        },
    ];
    runSync(policy, desired, api, true);
    const result = runSync(
        policy,
        { ...desired, body: "补充最新验收结果" },
        api,
        true,
    );
    assert.deepEqual(
        result.applied.map((a) => a.kind),
        ["comment-update"],
    );
    assert.match(state.comments[0].body, /其他人留言/);
});

test("部分写入报错后重读恢复；后端未采纳或重复受管评论时拒绝宣称成功", () => {
    const { state, api } = fixture();
    const write = api.write;
    api.write = (a) => {
        if (a.kind === "comment-create") throw Error("模拟超时");
        write(a);
    };
    assert.throws(() => runSync(policy, desired, api, true), /模拟超时/);
    api.write = write;
    assert.deepEqual(
        runSync(policy, desired, api, true).applied.map((a) => a.kind),
        ["comment-create"],
    );
    state.comments.push(structuredClone(state.comments[0]));
    assert.throws(() => stagePlan(policy, desired, state), /多条/);
    const stale = fixture();
    stale.api.write = () => {};
    assert.throws(() => runSync(policy, desired, stale.api, true), /未保留/);
});

test("只有当前版本回读一致才返回回执，PR 更新原结果评论", () => {
    const contract = structuredClone(policy);
    contract.labels.stage.queued = "阶段:待实施";
    contract.labels.stage.review = "阶段:PR评审";
    const { state, api } = fixture();
    const plan = { ...desired, stage: "queued", receipt: "plan_feedback", version: "a".repeat(64) };
    const result = { ...desired, receipt: "result_feedback", version: "b".repeat(40) };
    const prUrl = "https://github.com/phoben/aoy-erp/pull/42";
    const pr = { ...desired, stage: "review", receipt: "pr", version: "c".repeat(40),
        prUrl, checks: "passed", body: "已提交 " + prUrl };
    assert.equal(runSync(contract, plan, api, false).receipt, undefined);
    assert.equal(runSync(contract, plan, api, true).receipt.version, plan.version);
    assert.throws(() => runSync(contract, pr, api, true), /原交付结果评论/);
    const resultId = runSync(contract, result, api, true).receipt.commentId;
    const before = runSync(contract, pr, api, false);
    assert.equal(before.receipt, undefined);
    assert.ok(before.pending.some(({ kind }) => kind === "comment-update"));
    const write = api.write;
    api.write = (action) => {
        write(action);
        if (action.kind === "comment-update") throw Error("写入成功后超时");
    };
    assert.throws(() => runSync(contract, pr, api, true), /超时/);
    api.write = write;
    const retry = runSync(contract, pr, api, false);
    assert.equal(retry.receipt.commentId, resultId);
    assert.equal(retry.receipt.phase, "pr");
    assert.equal(retry.receipt.version, pr.version);
    assert.equal(retry.receipt.checks, "passed");
    assert.equal(retry.receipt.prUrl, prUrl);
    assert.equal(state.comments.length, 2);
    assert.deepEqual(runSync(contract, pr, api, true).applied, []);
    assert.equal(runSync(contract, { ...pr, checks: "pending" }, api, false).receipt, undefined);
});

test("拒绝越界操作、无授权写入、无效阶段、关闭的 Issue 和 PR", () => {
    const { state, api } = fixture();
    assert.throws(
        () => runSync({ ...policy, authority: {} }, desired, api, true),
        /授权/,
    );
    assert.equal(state.issue.type, null);
    assert.throws(
        () => stagePlan(policy, { ...desired, add: ["第三方标签"] }, state),
        /附加标签/,
    );
    assert.throws(
        () => stagePlan(policy, { ...desired, stage: "__proto__" }, state),
        /映射/,
    );
    state.issue.pull_request = {};
    assert.throws(() => stagePlan(policy, desired, state), /开放的 Issue/);
    delete state.issue.pull_request;
    state.issue.state = "closed";
    assert.throws(() => stagePlan(policy, desired, state), /开放的 Issue/);
});

test("按确认型项目合同逐类校验授权，未声明的 Type 不自动写入", () => {
    const contract = { ...policy, authority: { labels: "confirm", comments: "confirm" } };
    const { state, api } = fixture();
    assert.throws(() => runSync(contract, desired, api, true), /合同未授权/);
    assert.throws(() => runSync(contract, { ...desired, confirmed: ["labels", "comments"] }, api, true), /合同未授权/);
    assert.equal(state.issue.type, null);
    assert.equal(runSync(contract, { ...desired, confirmed: ["types", "labels", "comments"] }, api, true).applied.length, 5);
});

test("类型显示名校准仅接受已审核基线和 GitHub 实际 ID，其他合同项必须一致", () => {
    const blob = "c".repeat(40);
    const local = { ...policy, types: { feature: "新功能" }, github_type_ids: { feature: 17 }, approved_default_contract_blob: blob };
    const live = [{ id: 17, name: "新功能" }];
    checkContract(local, policy, blob, live);
    checkContract(local, local, "d".repeat(40), live);
    for (const [remote, sha, catalog] of [
        [policy, blob, [{ id: 18, name: "新功能" }]],
        [policy, blob, [{ id: 17, name: "调研" }]],
        [policy, "e".repeat(40), live],
        [{ ...policy, authority: {} }, blob, live],
        [{ ...policy, labels: {} }, blob, live],
        [{ ...policy, github_type_ids: { feature: 18 } }, blob, live],
    ]) assert.throws(() => checkContract(local, remote, sha, catalog));
});
