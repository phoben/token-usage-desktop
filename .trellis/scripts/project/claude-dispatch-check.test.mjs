import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { verifyClaudeRequest, verifyClaudeTranscript } from "./claude-dispatch-check.mjs";

const source = fileURLToPath(new URL("../../../", import.meta.url));
const model = "claude-sonnet-4-6";
const time = "2026-01-01T00:00:03Z";
const task = ".trellis/tasks/01-01-probe";
const session = "parent-1";
const agentId = "agent01";

function fixture(t) {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "claude-dispatch-")));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    function write(name, body) {
        const target = join(root, name);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, body);
        return target;
    }
    const file = ".trellis/scripts/common/workflow_selection.py";
    // 此处验证校验器与原生选择器的接口，选择优先级由本仓库的原生流程测试验证。
    write(file, 'def workflow_md_for_task(r, t): return r / ".trellis/workflow.md"\ndef _developer_workflow_id(r): return None\n');
    write(".trellis/scripts/common/config.py", 'def get_default_workflow(r): return None\n');
    for (const name of [".trellis/workflow.md", ".claude/agents/trellis-implement.md"]) {
        const to = write(name, "");
        copyFileSync(join(source, name), to);
    }
    write(task + "/task.json", '{"id":"probe"}');
    const record = {
        type: "assistant", cwd: root, sessionId: session, agentId, effort: "medium",
        attributionAgent: "trellis-implement", timestamp: time, message: { model },
    };
    const ref = `native/projects/repo/${session}/subagents/agent-${agentId}.jsonl`;
    const options = { configDir: join(root, "native"), receipt: ref, session, agentId, since: "2026-01-01T00:00:00Z" };
    function receipt(rewrite = {}, taskRef = task, injected = false) {
        const request = (injected ? "<!-- trellis-hook-injected -->\n\n## Your Task\n\n" : "") + "Active task: " + taskRef;
        write(ref, [
            { type: "user", cwd: root, sessionId: session, timestamp: time, message: { content: request } },
            { ...record, ...rewrite },
        ].map((line) => JSON.stringify(line)).join("\n"));
        return options;
    }
    return { root, write, receipt, options };
}

test("Claude 按生效流程取得原生角色和模型，与实际执行结论分开", (t) => {
    const f = fixture(t);
    const result = verifyClaudeRequest(f.root, task, "2.1");
    assert.deepEqual([result.role, result.model, result.effort, result.actualVerified],
        ["trellis-implement", "sonnet", "medium", false]);
    assert.equal(verifyClaudeRequest(f.root, task, "1.2").role, "主会话");
    assert.throws(() => verifyClaudeRequest(f.root, task, "2.1", { model: "opus" }), /批准依据/);
    f.write(task + "/approval.md", "批准本轮使用 opus medium");
    assert.equal(verifyClaudeRequest(f.root, task, "2.1", {
        model: "opus", approval: task + "/approval.md", quote: "批准本轮使用 opus medium",
    }).model, "opus");
});

test("宿主回执必须匹配本轮会话、任务、实际角色、型号和强度", async (t) => {
    const f = fixture(t);
    const expected = verifyClaudeRequest(f.root, task, "2.1");
    const result = await verifyClaudeTranscript(f.root, expected, f.receipt());
    assert.equal(result.actualModel, model);
    assert.equal(result.actualVerified, true);
    assert.equal((await verifyClaudeTranscript(f.root, expected, f.receipt({}, task, true))).actualVerified, true);
    await assert.rejects(verifyClaudeTranscript(f.root, expected, f.receipt({ effort: "low" })), /实际型号或强度/);
    await assert.rejects(verifyClaudeTranscript(f.root, expected, f.receipt({ message: { model: "claude-opus-4-6" } })), /实际型号或强度/);
    await assert.rejects(verifyClaudeTranscript(f.root, expected, f.receipt({}, ".trellis/tasks/other")), /无法从本轮/);
    await assert.rejects(verifyClaudeTranscript(f.root, expected, {
        ...f.receipt(), since: "2026-01-01T00:00:05Z",
    }), /无法从本轮/);
    await assert.rejects(verifyClaudeTranscript(f.root, expected, {
        ...f.receipt(), agentId: "another",
    }), /身份不同/);
});
