import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";

const sha = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const stageNames = {
    start: "1.4 规划反馈",
    resume: "1.4 规划反馈",
    commit: "2.2 测试验收",
    archive: "3.5 实施结果反馈",
    push: "3.6 任务归档或 3.5 实施结果反馈",
    pr: "3.7 PR 交付",
};

function requireThat(condition, message) {
    if (!condition) throw new Error(message);
}

const hasText = (value) => typeof value === "string" && Boolean(value.trim());
const hash = (value) => createHash("sha256").update(value).digest("hex");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const sorted = (values) => [...values].sort();
const splitZero = (text) => text.split("\0").filter(Boolean);

function inside(root, file) {
    const relative = path.relative(root, file);
    return relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative);
}

function repoPath(value) {
    requireThat(hasText(value) && !/[\\:\0]/.test(value) &&
        value.split("/").every((part) => part && part !== "." && part !== ".." && part.toLowerCase() !== ".git"),
    "需要项目内的规范相对路径：" + value);
    return value;
}

function checkedList(values, label, validate = hasText) {
    requireThat(Array.isArray(values) && values.every(validate) && new Set(values).size === values.length, label + "缺失、重复或格式无效");
    return values;
}

function git(root, args) {
    return execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
}

function scopePaths(values) {
    return sorted(checkedList(values, "受验路径").map(repoPath));
}

function commitId(root, value, label) {
    requireThat(typeof value === "string" && sha.test(value), label + "需要完整提交 SHA");
    requireThat(git(root, ["cat-file", "-t", value]).trim() === "commit", label + "必须是提交");
    return value;
}

function fileIn(root, base, filename) {
    const file = fs.realpathSync(path.resolve(base, repoPath(filename)));
    requireThat(inside(root, file) && inside(base, file) && fs.statSync(file).isFile() &&
        fs.statSync(file).size > 0, "文件缺失、为空或越界：" + filename);
    return file;
}

function proofReference(root, task, value) {
    requireThat(hasText(value), "缺少证据定位");
    if (/^(?:https:\/\/[^\s/]+\/[^\s]+|session:[^\s]+)$/.test(value)) return;
    if (value.startsWith("task:")) fileIn(root, task, value.slice(5));
    else fileIn(root, root, value);
}

function issueReceipt(meta, receipt, phase, version) {
    if (meta.source_kind !== "github_issue") return;
    const issue = Number(meta.github_issue);
    requireThat(Number.isSafeInteger(issue) && issue > 0 &&
        /^[\w.-]+\/[\w.-]+$/.test(meta.github_repo) &&
        meta.github_issue_url === `https://github.com/${meta.github_repo}/issues/${issue}`,
    "GitHub 来源身份不一致");
    requireThat(receipt?.verified === true && receipt.repository === meta.github_repo &&
        receipt.issue === issue && receipt.phase === phase && receipt.version === version &&
        typeof receipt.commentId === "string" && /^[1-9]\d*$/.test(receipt.commentId),
    phase + " 缺少当前来源和版本的已核验评论回执");
}

function planVersion(root, task, plan) {
    requireThat(["light", "complex"].includes(plan?.kind), "缺少规划类型");
    requireThat(Array.isArray(plan.requirements) && plan.requirements.length > 0 &&
        plan.requirements.every((item) => hasText(item?.id) && typeof item.required === "boolean"),
    "需要逐项登记批准的需求编号及是否必验");
    checkedList(plan.requirements.map((item) => item.id), "需求编号");
    requireThat(plan.requirements.some((item) => item.required), "至少需要一项必验需求");
    const actions = sorted(checkedList(plan.actions, "交付动作",
        (value) => ["start", "commit", "archive", "push", "pr"].includes(value)));
    const names = ["prd.md", "design.md", "implement.md",
        ...scopePaths(plan.extraArtifacts ?? [])];
    checkedList(names, "规划工件");
    const artifacts = names.flatMap((name) => {
        const required = name === "prd.md" || plan.kind === "complex" || !names.slice(0, 3).includes(name);
        if (!required && !fs.existsSync(path.join(task, name))) return [];
        return [[name, hash(fs.readFileSync(fileIn(root, task, name)))]];
    });
    return hash(JSON.stringify({ kind: plan.kind, requirements: plan.requirements.map(({ id, required }) => [id, required]),
        actions, base: plan.base ?? null, branch: plan.branch ?? null, artifacts }));
}

function gitPaths(root, args) {
    return sorted(splitZero(git(root, [...args, "-z", "--"])));
}

function snapshot(root, paths, source) {
    const worktree = source === "worktree";
    const index = source === "index" || worktree;
    const fileMode = worktree && git(root, ["config", "--type=bool", "--default=false", "core.filemode"]).trim() === "true";
    return paths.map((name) => {
        const args = index ? ["ls-files", "--stage", "-z", "--", name] :
            ["ls-tree", "-z", "--full-tree", source, "--", name];
        // 按字面路径匹配，避免 Git pathspec 扩展。
        const records = splitZero(git(root, ["--literal-pathspecs", ...args]));
        requireThat(records.length <= 1, "路径存在未解决的冲突：" + name);
        const recorded = records.length ? records[0].split("\t", 1)[0].split(" ") : [];
        requireThat(!index || !recorded.length || recorded[2] === "0", "路径存在未解决的冲突：" + name);
        if (!worktree) return { path: name, mode: recorded[0] ?? null, oid: recorded[index ? 1 : 2] ?? null };
        const absolute = path.join(root, name);
        const stat = fs.lstatSync(absolute, { throwIfNoEntry: false });
        if (!stat) return { path: name, mode: null, oid: null };
        requireThat(inside(root, fs.realpathSync(path.dirname(absolute))), "受验路径越界：" + name);
        if (stat.isSymbolicLink()) {
            const target = fs.readlinkSync(absolute, { encoding: "buffer" });
            const oid = execFileSync("git", ["hash-object", "--stdin"], { cwd: root, input: target, encoding: "utf8" }).trim();
            return { path: name, mode: "120000", oid };
        }
        requireThat(stat.isFile(), "受验路径必须是文件：" + name);
        const mode = fileMode ? ((stat.mode & 0o100) ? "100755" : "100644") : recorded[0] ?? "100644";
        const options = mode === "120000" ? ["--no-filters"] : ["--path=" + name];
        return { path: name, mode, oid: git(root, ["hash-object", ...options, "--", name]).trim() };
    });
}

function verifyAcceptance(root, task, plan, approval, acceptance, source) {
    requireThat(acceptance?.planVersion === approval.version && hasText(acceptance.environment) &&
        hasText(acceptance.session), "缺少当前方案的验收环境、会话或版本");
    const requirements = plan.requirements;
    const items = acceptance.items;
    requireThat(Array.isArray(items) && items.length === requirements.length &&
        items.every((item) => hasText(item?.id)), "逐项验收记录不完整");
    const ids = sorted(checkedList(items.map((item) => item.id), "验收编号"));
    requireThat(isDeepStrictEqual(ids, sorted(requirements.map((item) => item.id))), "验收编号与获批需求不一致");
    for (const requirement of requirements) {
        const item = items.find(({ id }) => id === requirement.id);
        requireThat(["passed", "not-applicable"].includes(item.status) &&
            (!requirement.required || item.status === "passed"), `验收未通过：${item.id}`);
        if (item.status === "not-applicable") requireThat(hasText(item.reason), `缺少不适用理由：${item.id}`);
        else {
            requireThat(["scenario", "role", "expected", "actual", "method"].every((key) => hasText(item[key])),
                `验收场景、角色、预期、实测或方法缺失：${item.id}`);
            proofReference(root, task, item.evidence);
        }
    }
    const affected = checkedList(acceptance.recheckIds ?? [], "受影响需求编号", (id) => ids.includes(id));
    requireThat(["sub-agent", "inline"].includes(acceptance.mode), "缺少验收执行方式");
    requireThat(!acceptance.fixSession || affected.length > 0, "检查者修复后缺少受影响验收项");
    if (affected.length && acceptance.mode === "sub-agent") {
        requireThat(hasText(acceptance.fixSession) && acceptance.fixSession !== acceptance.session &&
            affected.every((id) => items.some((item) => item.id === id && item.status === "passed" &&
                item.session === acceptance.session)), "受影响项尚未由新的独立会话复验");
    }
    requireThat(Array.isArray(acceptance.snapshot) && acceptance.snapshot.length > 0, "缺少受验内容快照");
    const paths = scopePaths(acceptance.snapshot.map((entry) => entry.path));
    requireThat(isDeepStrictEqual(snapshot(root, paths, source), acceptance.snapshot), "待交付内容与受验版本不一致，重验受影响项");
    return paths;
}

function verifyScope(root, taskRelative, acceptance, accepted, source) {
    const base = commitId(root, acceptance.base, "本轮实施基线");
    const support = scopePaths(acceptance.supportPaths ?? []);
    const originalTask = ".trellis/tasks/" + path.posix.basename(taskRelative);
    requireThat(support.every((name) => name.startsWith(taskRelative + "/") || name.startsWith("docs/tests/") ||
        (taskRelative.startsWith(".trellis/tasks/archive/") && name.startsWith(originalTask + "/"))),
    "附带提交仅允许本任务工件与约定入库的验收证据");
    const head = source === "index" ? "HEAD" : source;
    requireThat(git(root, ["merge-base", base, head]).trim() === base, "实施基线需要属于当前交付历史");
    const sourceArgs = source === "index" ? ["--cached", base] : [base, source];
    const changed = gitPaths(root, ["diff", ...sourceArgs, "--name-only", "--no-renames"]);
    const allowed = (name) => accepted.includes(name) || support.includes(name);
    requireThat(changed.every(allowed) && (source === "index" || accepted.every((name) => changed.includes(name))),
        "实际变更范围与受验范围或附带工件白名单不符");
    if (source === "index") {
        const staged = gitPaths(root, ["diff", "--cached", "--name-only", "--no-renames"]);
        requireThat(staged.length > 0 && staged.every(allowed), "实际暂存包含他者内容或缺少本任务变更");
        const selected = accepted.filter((name) => changed.includes(name));
        requireThat(isDeepStrictEqual(snapshot(root, selected, "index"),
            acceptance.snapshot.filter((entry) => selected.includes(entry.path))),
        "暂存内容与受验版本不一致");
        return staged;
    }
}

function verifyDelivery(root, base, workSha, proof, taskRelative, taskJson) {
    const archive = commitId(root, proof.archiveSha, "归档提交");
    const journal = commitId(root, proof.journalSha, "日志提交");
    const head = git(root, ["rev-parse", "HEAD"]).trim();
    const branch = git(root, ["branch", "--show-current"]).trim();
    requireThat(branch && branch === proof.branch, "当前分支与原任务工作分支不一致");
    requireThat(taskRelative.startsWith(".trellis/tasks/archive/"), "PR 交付需要明确的任务档案");
    const ancestor = (older, newer) => git(root, ["merge-base", older, newer]).trim() === older;
    requireThat(base !== head && archive !== journal && ancestor(base, workSha) &&
        ancestor(base, archive) && ancestor(archive, journal) && ancestor(journal, head) &&
        ancestor(workSha, head) && (ancestor(workSha, archive) || ancestor(journal, workSha)),
    "工作、归档、日志与待推送 HEAD 的提交关系不一致");
    const archiveTask = JSON.parse(git(root, ["show", archive + ":" + taskRelative + "/task.json"]));
    requireThat(archiveTask.status === "completed" && archiveTask.id === taskJson.id, "归档提交中没有对应的完成任务档案");
    const journalFiles = gitPaths(root, ["diff-tree", "--no-commit-id", "--name-only", "-r", journal]);
    const journalPath = repoPath(proof.journalEvidence);
    requireThat(journalPath.startsWith(".trellis/workspace/") && journalFiles.includes(journalPath) &&
        git(root, ["show", journal + ":" + journalPath]).trim(), "日志提交缺少指定的会话记录");
    const actual = git(root, ["rev-list", "--reverse", base + ".." + head]).trim().split(/\s+/);
    requireThat(isDeepStrictEqual(actual, proof.approvedCommits), "待推送提交与经核对的授权清单不一致");
    return head;
}

export function executeGate(cwd, options) {
    const root = fs.realpathSync(git(cwd, ["rev-parse", "--show-toplevel"]).trim());
    const tasks = fs.realpathSync(path.join(root, ".trellis/tasks"));
    const task = fs.realpathSync(path.resolve(root, options.task ?? ""));
    requireThat(task !== tasks && inside(tasks, task) && inside(root, task), "需要明确的当前仓库任务目录");
    const taskRelative = path.relative(root, task).split(path.sep).join("/");
    const taskJson = readJson(fileIn(root, task, "task.json"));
    const meta = taskJson.meta ?? {};
    const { plan, approval, acceptance, feedback } = readJson(fileIn(root, task, "delivery.json"));
    const stage = options.stage;
    if (stage === "snapshot") {
        const paths = scopePaths(options.path);
        requireThat(paths.length > 0, "至少需要一个受验路径");
        return { snapshot: snapshot(root, paths, "worktree") };
    }
    const version = planVersion(root, task, plan);
    if (stage === "plan-version") return { version };
    requireThat(Object.hasOwn(stageNames, stage), "未知交付校验阶段");
    requireThat(approval?.version === version, "批准记录与当前方案版本不一致，回到 1.4 规划反馈");
    proofReference(root, task, approval.reference);
    requireThat(plan.actions.includes(stage === "resume" ? "start" : stage), "未批准动作：" + stage);
    const proof = options.proof ? readJson(fileIn(root, root, options.proof)) : {};
    if (stage === "start" || stage === "resume") {
        const archived = taskRelative.startsWith(".trellis/tasks/archive/");
        requireThat(archived === (stage === "resume"), "活动任务使用 start，归档任务使用 resume");
        proofReference(root, task, feedback?.plan?.reference);
        issueReceipt(meta, feedback.plan.receipt, "plan_feedback", version);
        return { stage, version };
    }
    const workSha = stage === "commit" ? null : commitId(root, options.work, "工作版本");
    const accepted = verifyAcceptance(root, task, plan, approval, acceptance, workSha ?? "worktree");
    const staged = verifyScope(root, taskRelative, acceptance, accepted, workSha ?? "index");
    if (stage === "commit") {
        return { stage, version, staged };
    }
    const result = proof.resultFeedback ?? feedback?.result;
    requireThat(result?.version === workSha, "结果反馈未绑定本轮工作 SHA");
    proofReference(root, task, result.reference);
    issueReceipt(meta, result.receipt, "result_feedback", workSha);
    if (stage === "archive") {
        requireThat(!taskRelative.startsWith(".trellis/tasks/archive/") && taskJson.status !== "completed",
            "任务已归档或已完成，先核对状态再恢复");
        requireThat(workSha === git(root, ["rev-parse", "HEAD"]).trim(), "当前 HEAD 与待归档工作提交不一致");
        return { stage, workSha };
    }
    requireThat(plan.actions.includes("push") && plan.actions.includes("pr"), "推送与 PR 均需授权");
    requireThat(proof.branch === plan.branch, "交付分支与批准方案不一致");
    const base = commitId(root, plan.base, "批准基线");
    const head = verifyDelivery(root, base, workSha, proof, taskRelative, taskJson);
    requireThat(isDeepStrictEqual(snapshot(root, accepted, head), acceptance.snapshot),
        "待推送 HEAD 的业务内容与受验版本不一致");
    if (stage === "pr") {
        requireThat(proof.pr?.head === head && /^https:\/\/[^\s/]+\/[^\s]+$/.test(proof.pr.url) &&
            proof.pr.checks === "passed", "尚未核验实际 PR HEAD 或必需检查未通过");
        proofReference(root, task, proof.pr.reference);
        issueReceipt(meta, proof.pr.receipt, "pr", head);
        if (meta.source_kind === "github_issue") requireThat(
            proof.pr.receipt.commentId === result.receipt.commentId &&
                proof.pr.url.startsWith(`https://github.com/${meta.github_repo}/pull/`) &&
                proof.pr.receipt.prUrl === proof.pr.url && proof.pr.receipt.checks === proof.pr.checks,
            "PR 回填必须复用原结果评论并对应当前 PR 与检查结论");
    }
    return { stage, workSha, head };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    let stage;
    try {
        const { values } = parseArgs({ options: {
            stage: { type: "string" }, task: { type: "string" }, work: { type: "string" },
            proof: { type: "string" }, path: { type: "string", multiple: true },
        } });
        stage = values.stage;
        console.log(JSON.stringify(executeGate(process.cwd(), values), null, 2));
    } catch (error) {
        console.error(`交付校验失败：${error.message}${stageNames[stage] ? `。请核对 ${stageNames[stage]}` : ""}`);
        process.exitCode = 1;
    }
}
