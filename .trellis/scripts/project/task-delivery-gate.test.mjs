import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { executeGate } from "./task-delivery-gate.mjs";

const entry = fileURLToPath(new URL("./task-delivery-gate.mjs", import.meta.url));

function fixture(t, { issue = false } = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "aoy-delivery-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
    const write = (file, value) => {
        const location = path.join(root, file);
        fs.mkdirSync(path.dirname(location), { recursive: true });
        fs.writeFileSync(location, typeof value === "string" ? value : JSON.stringify(value, null, 2));
    };
    git("init", "-b", "topic");
    git("config", "user.name", "Workflow fixture");
    git("config", "user.email", "fixture@example.invalid");
    git("config", "core.autocrlf", "false");
    write("行为.txt", "旧行为\n");
    write("other.txt", "他者基线\n");
    write("remove.txt", "旧文件\n");
    git("add", "--", "行为.txt", "other.txt", "remove.txt");
    git("commit", "-m", "基线");
    const base = git("rev-parse", "HEAD");
    let task = ".trellis/tasks/11-19-demo";
    const meta = issue ? {
        source_kind: "github_issue", github_repo: "example/erp", github_issue: 41,
        github_issue_url: "https://github.com/example/erp/issues/41",
    } : {};
    write(task + "/task.json", { id: "demo", status: "planning", meta });
    write(task + "/prd.md", "R1 修复重复扣减。\nR2 可选检查。\n");
    write(task + "/evidence.txt", "测试证据\n");
    const delivery = {
        plan: { kind: "light", requirements: [{ id: "R1", required: true }, { id: "R2", required: false }],
            actions: ["start", "commit", "archive", "push", "pr"], base, branch: "topic" },
        feedback: { plan: { reference: "session:plan-message" } },
    };
    const save = () => write(task + "/delivery.json", delivery);
    const gate = (stage, options) => executeGate(root, { task, stage, ...options });
    const receipt = (phase, version) => ({
        repository: "example/erp", issue: 41, phase, version, commentId: "42", verified: true,
    });
    save();
    const { version } = gate("plan-version");
    delivery.approval = { reference: "session:approval-message", version };
    if (issue) delivery.feedback.plan.receipt = receipt("plan_feedback", version);
    save();
    const verify = (files = ["行为.txt"]) => {
        write("行为.txt", "修复重复扣减\n");
        delivery.acceptance = {
            planVersion: delivery.approval.version, base, environment: "隔离环境、构建 A",
            session: "check-2", mode: "sub-agent", snapshot: gate("snapshot", { path: files }).snapshot,
            items: [
                { id: "R1", status: "passed", scenario: "发货单重试", role: "仓管员", expected: "扣一次",
                    actual: "扣一次", method: "操作与数据对照", evidence: "task:evidence.txt" },
                { id: "R2", status: "not-applicable", reason: "仅适用于另一业务入口" },
            ],
        };
        save();
    };
    function archive(work) {
        const archived = ".trellis/tasks/archive/2026-11/11-19-demo";
        fs.mkdirSync(path.dirname(path.join(root, archived)), { recursive: true });
        fs.renameSync(path.join(root, task), path.join(root, archived));
        task = archived;
        write(task + "/task.json", { id: "demo", status: "completed", meta });
        git("add", "--", task);
        git("commit", "-m", "归档");
        const archiveSha = git("rev-parse", "HEAD");
        write(".trellis/workspace/demo/journal.md", work + "\n");
        git("add", "--", ".trellis/workspace/demo/journal.md");
        git("commit", "-m", "记录日志");
        const journalSha = git("rev-parse", "HEAD");
        const proof = { branch: "topic", archiveSha, journalSha, journalEvidence: ".trellis/workspace/demo/journal.md",
            approvedCommits: git("rev-list", "--reverse", base + "..HEAD").split(/\s+/) };
        return proof;
    }
    return { root, git, write, delivery, save, gate, receipt, verify, archive, task: () => task };
}

test("轻量规划可启动，复杂工件缺失或批准版本过期会失败", (t) => {
    const f = fixture(t);
    assert.equal(f.gate("start").stage, "start");
    f.delivery.plan.kind = "complex";
    f.save();
    assert.throws(() => f.gate("start"), /design.md/);
    f.delivery.plan.kind = "light";
    f.save();
    f.write(f.task() + "/prd.md", "已修改的方案\n");
    const run = spawnSync(process.execPath, [entry, "--stage", "start", "--task", f.task()], { cwd: f.root, encoding: "utf8" });
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, /批准记录与当前方案版本不一致/);
});

test("源 Issue 回执离线复用，只有 ID、串单和上一轮版本都失败", (t) => {
    const f = fixture(t, { issue: true });
    assert.equal(f.gate("start").stage, "start");
    const original = f.delivery.feedback.plan.receipt;
    for (const receipt of [{ commentId: "42" }, { ...original, issue: 40 },
        { ...original, repository: "other/erp" }, { ...original, version: "1".repeat(64) }]) {
        f.delivery.feedback.plan.receipt = receipt;
        f.save();
        assert.throws(() => f.gate("start"), /已核验评论回执/);
    }
    f.delivery.feedback.plan.receipt = original;
    f.save();
    assert.equal(f.gate("start").stage, "start");
});

test("必要项阻塞或证据缺失时禁止提交，检查者修复后需要独立复验", (t) => {
    const f = fixture(t);
    f.verify();
    f.git("add", "--", "行为.txt");
    const [item] = f.delivery.acceptance.items;
    item.status = "blocked";
    f.save();
    assert.throws(() => f.gate("commit"), /验收未通过/);
    item.status = "passed";
    item.evidence = "task:missing.txt";
    f.save();
    assert.throws(() => f.gate("commit"), /missing.txt/);
    item.evidence = "task:evidence.txt";
    Object.assign(f.delivery.acceptance, { fixSession: "check-2", recheckIds: ["R1"] });
    f.save();
    assert.throws(() => f.gate("commit"), /独立会话/);
    f.delivery.acceptance.session = item.session = "check-3";
    f.save();
    assert.deepEqual(f.gate("commit").staged, ["行为.txt"]);
});

test("代码变化、错误暂存会失败，他者暂存保持不动，支持隔离索引", (t) => {
    const f = fixture(t);
    f.verify();
    f.git("add", "--", "行为.txt");
    f.write("行为.txt", "验收后修改\n");
    assert.throws(() => f.gate("commit"), /受验版本不一致/);
    f.git("add", "--", "行为.txt");
    f.write("行为.txt", "修复重复扣减\n");
    assert.throws(() => f.gate("commit"), /暂存内容与受验版本不一致/);
    f.git("add", "--", "行为.txt");
    f.write("other.txt", "其他会话暂存\n");
    f.git("add", "--", "other.txt");
    assert.throws(() => f.gate("commit"), /白名单|他者/);
    const before = f.git("diff", "--cached", "--name-only");
    const env = { ...process.env, GIT_INDEX_FILE: path.join(f.root, ".git", "isolated.index") };
    const isolated = (...args) => execFileSync("git", args, { cwd: f.root, env });
    isolated("read-tree", "HEAD");
    isolated("add", "--", "行为.txt");
    const run = spawnSync(process.execPath, [entry, "--stage", "commit", "--task", f.task()], { cwd: f.root, env, encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout).staged, ["行为.txt"]);
    assert.equal(f.git("diff", "--cached", "--name-only"), before);
});

test("分批提交并核对新增、删除和最终范围，归档后可继续交付", (t) => {
    const f = fixture(t, { issue: true });
    f.write("new.txt", "新增\n");
    fs.unlinkSync(path.join(f.root, "remove.txt"));
    f.verify(["new.txt", "remove.txt", "行为.txt"]);
    f.git("add", "--", "行为.txt");
    assert.equal(f.gate("commit").stage, "commit");
    f.git("commit", "-m", "修复代码");
    f.git("add", "--", "new.txt", "remove.txt");
    assert.equal(f.gate("commit").stage, "commit");
    f.git("commit", "-m", "更新测试");
    const work = f.git("rev-parse", "HEAD");
    assert.throws(() => f.gate("archive", { work }), /未绑定/);
    f.delivery.feedback.result = { reference: "session:result-message", version: work, receipt: f.receipt("result_feedback", work) };
    f.save();
    assert.equal(f.gate("archive", { work }).stage, "archive");
    const proof = f.archive(work);
    f.write("proof.json", proof);
    assert.throws(() => f.gate("start"), /归档任务使用 resume/);
    assert.equal(f.gate("resume").stage, "resume");
    assert.equal(f.gate("push", { work, proof: "proof.json" }).head, proof.journalSha);
    proof.pr = { head: proof.journalSha, url: "https://github.com/example/erp/pull/9", checks: "passed",
        reference: "session:pr-readback" };
    f.write("proof.json", proof);
    assert.throws(() => f.gate("pr", { work, proof: "proof.json" }), /已核验评论回执/);
    proof.pr.receipt = { ...f.receipt("pr", proof.journalSha), commentId: "43", prUrl: proof.pr.url, checks: "pending" };
    f.write("proof.json", proof);
    assert.throws(() => f.gate("pr", { work, proof: "proof.json" }), /原结果评论/);
    proof.pr.receipt.commentId = "42";
    f.write("proof.json", proof);
    assert.throws(() => f.gate("pr", { work, proof: "proof.json" }), /检查结论/);
    proof.pr.receipt.checks = "passed";
    f.write("proof.json", proof);
    assert.equal(f.gate("pr", { work, proof: "proof.json" }).stage, "pr");

    f.write("行为.txt", "在原 PR 上修订复验\n");
    f.delivery.acceptance.base = proof.journalSha;
    f.delivery.acceptance.snapshot = f.gate("snapshot", { path: ["行为.txt"] }).snapshot;
    f.delivery.acceptance.supportPaths = [f.task() + "/delivery.json"];
    f.save();
    f.git("add", "--", "行为.txt", f.task() + "/delivery.json");
    assert.equal(f.gate("commit").stage, "commit");
    f.git("commit", "-m", "原 PR 业务修订");
    const revised = f.git("rev-parse", "HEAD");
    proof.approvedCommits.push(revised);
    proof.resultFeedback = { reference: "session:revision-feedback", version: revised,
        receipt: f.receipt("result_feedback", revised) };
    f.write("proof.json", proof);
    assert.equal(f.gate("push", { work: revised, proof: "proof.json" }).head, revised);
    assert.throws(() => f.gate("pr", { work: revised, proof: "proof.json" }), /实际 PR HEAD/);
    f.git("add", "--", "proof.json");
    f.git("commit", "-m", "额外未批准变更");
    assert.throws(() => f.gate("push", { work: revised, proof: "proof.json" }), /授权清单不一致/);
});
