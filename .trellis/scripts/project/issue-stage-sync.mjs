import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";

function requireValue(value, message) {
    if (!value) throw new Error(message);
}

function input(file) {
    return fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
}

export function checkContract(local, remote, blob, liveTypes = []) {
    const { approved_default_contract_blob: localPin, ...localPolicy } = local;
    const { approved_default_contract_blob: remotePin, ...remotePolicy } =
        remote;
    requireValue(
        local.schema_version === 1 && local.provider === "github",
        "不支持的项目合同",
    );
    requireValue(
        isDeepStrictEqual(local.repository, remote.repository),
        "默认分支与本地合同的仓库身份不同",
    );
    if (local.github_type_ids || remote.github_type_ids) {
        const { types, github_type_ids: ids, ...other } = localPolicy;
        const { types: oldTypes, github_type_ids: oldIds, ...oldOther } = remotePolicy;
        const keys = Object.keys(types).sort();
        requireValue(ids && keys.length && isDeepStrictEqual(keys, Object.keys(ids).sort()) &&
            isDeepStrictEqual(keys, Object.keys(oldTypes).sort()) &&
            new Set(Object.values(ids)).size === keys.length &&
            keys.every(key => Number.isSafeInteger(ids[key]) &&
                liveTypes.some(type => type.id === ids[key] && type.name === types[key])),
            "本地类型 ID 或名称与 GitHub 实际定义不同");
        requireValue(isDeepStrictEqual(other, oldOther), "默认分支的标签、权限或其他合同配置不同");
        requireValue(!oldIds || isDeepStrictEqual(ids, oldIds), "默认分支的类型 ID 映射不同");
        requireValue((oldIds && isDeepStrictEqual(types, oldTypes)) ||
            (/^[a-f0-9]{40}$/.test(blob) && localPin === blob),
            "类型名称校准需要已审核的默认分支合同版本");
        return;
    }
    requireValue(
        isDeepStrictEqual(local.types, remote.types) && isDeepStrictEqual(local.labels, remote.labels),
        "类型或标签映射与默认分支不同，请先核实项目合同",
    );
    requireValue(
        isDeepStrictEqual(localPolicy, remotePolicy) ||
            (/^[a-f0-9]{40}$/.test(blob) && localPin === blob),
        "工作树合同与默认分支不同；请审查差异并记录已核对的默认分支合同 blob",
    );
}

export function stagePlan(contract, desired, state) {
    requireValue(
        state.issue.state === "open" && !state.issue.pull_request,
        "只能同步开放的 Issue",
    );
    const stage = contract.labels.stage[desired.stage];
    const type = contract.types[desired.type];
    requireValue(
        typeof stage === "string" && typeof type === "string",
        "阶段或类型未映射",
    );
    const content = desired.body.trim().replaceAll("\r\n", "\n");
    requireValue(
        content && !content.includes("<!-- issue-workflow:") && !content.includes("<!-- issue-receipt:"),
        "回复正文不能为空或包含受管标记",
    );
    const { marker, versionMarker, comments } = managedComment(desired, state);
    if (desired.receipt === "pr") {
        const prefix = `https://${contract.repository.host}/${contract.repository.full_name}/pull/`;
        requireValue(typeof desired.prUrl === "string" && desired.prUrl.startsWith(prefix) &&
            /^[1-9]\d*$/.test(desired.prUrl.slice(prefix.length)) && content.includes(desired.prUrl),
        "PR 回填正文需包含关联仓库的正确 PR 链接");
    }
    let body = marker + "\n" + content + versionMarker;
    if (desired.lifecycle) {
        requireValue(["release", "confirmation"].includes(desired.stage) && !desired.receipt &&
            comments.length === 1, "合并回写需要唯一的原交付结果评论");
        const divider = "\n\n<!-- issue-release-facts -->\n";
        const original = comments[0].body.trim().replaceAll("\r\n", "\n").split(divider)[0];
        body = original + divider + content;
    }
    requireValue(
        comments.length <= 1,
        "同一作者和阶段有多条受管评论，需要核对",
    );
    requireValue(desired.receipt !== "pr" || comments.length === 1, "PR 回填需要原交付结果评论");
    const labels = new Set(state.issue.labels.map((label) => label.name));
    const stages = Object.values(contract.labels.stage);
    const extras = ["modules", "blockers", "resolution"].flatMap((group) =>
        Object.values(contract.labels[group] ?? {}),
    );
    const add = desired.add ?? [];
    const remove = desired.remove ?? [];
    requireValue(
        [...add, ...remove].every((label) => extras.includes(label)) &&
            !remove.some((label) => add.includes(label)),
        "附加标签必须来自项目合同，且增删不能冲突",
    );
    const plan = [];
    if (state.issue.type?.name !== type) plan.push({ kind: "type", type });
    for (const label of new Set([stage, ...add]))
        if (!labels.has(label)) plan.push({ kind: "label-add", label });
    for (const label of labels)
        if (
            (stages.includes(label) && label !== stage) ||
            remove.includes(label)
        )
            plan.push({ kind: "label-remove", label });
    if (!comments.length) plan.push({ kind: "comment-create", body });
    else if (comments[0].body.trim().replaceAll("\r\n", "\n") !== body)
        plan.push({ kind: "comment-update", id: comments[0].id, body });
    return plan;
}

function managedComment(desired, state) {
    const phases = { plan_feedback: "queued", result_feedback: "delivery", pr: "review" };
    let versionMarker = "";
    if (desired.receipt || desired.version || desired.prUrl || desired.checks) {
        const pr = desired.receipt === "pr";
        const validChecks = ["pending", "failed", "passed"].includes(desired.checks);
        requireValue(Object.hasOwn(phases, desired.receipt) &&
            phases[desired.receipt] === desired.stage &&
            (desired.receipt === "plan_feedback" ? /^[a-f0-9]{64}$/ : /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/).test(desired.version) &&
            (pr ? validChecks : !desired.checks && !desired.prUrl),
        "回执阶段与版本无效");
        const checkMarker = pr ? ":" + desired.checks : "";
        versionMarker = `\n\n<!-- issue-receipt:${desired.receipt}:${desired.version}${checkMarker} -->`;
    }
    const commentStage = desired.receipt === "pr" || desired.lifecycle ? "delivery" : desired.stage;
    const marker = `<!-- issue-workflow:${state.issue.number}:${commentStage} -->`;
    const comments = state.comments.filter(
        (c) => c.user.login === state.actor && c.body.split(/\r?\n/)[0] === marker,
    );
    return { marker, versionMarker, comments };
}

export function runSync(contract, desired, api, apply) {
    let state;
    const plan = () => {
        state = api.read();
        return stagePlan(contract, desired, state);
    };
    const result = (pending, applied) => {
        if (!desired.receipt || pending.length) return { pending, applied };
        const [comment] = managedComment(desired, state).comments;
        requireValue(comment?.id, "远端回读未返回评论 ID");
        return { pending, applied, receipt: {
            repository: contract.repository.full_name,
            issue: state.issue.number,
            phase: desired.receipt,
            version: desired.version,
            commentId: String(comment.id),
            verified: true,
            ...(desired.receipt === "pr" ? { prUrl: desired.prUrl, checks: desired.checks } : {}),
        } };
    };
    const initial = plan();
    if (!apply || !initial.length) return result(initial, []);
    const canApply = (action) => {
        const category = {
            type: "types",
            "label-add": "labels",
            "label-remove": "labels",
            "comment-create": "comments",
            "comment-update": "comments",
        }[action.kind];
        // 未声明 Type 常设授权的项目仍须单独确认 Type 写入。
        const policy = contract.authority?.[category] ?? (category === "types" ? "confirm" : undefined);
        return policy === "automatic" || (policy === "confirm" && desired.confirmed?.includes(category));
    };
    requireValue(initial.every(canApply), "合同未授权自动执行所需动作");
    const applied = [];
    // 一次只变更一个对象。回读后再计划，保留其他人同时添加的标签。
    let pending = initial;
    while (pending.length) {
        const action = pending[0];
        requireValue(canApply(action), "本次新发现的差异超出授权");
        requireValue(
            !applied.some((old) => isDeepStrictEqual(old, action)),
            "远端未保留写入结果或有并发冲突，请重新核对",
        );
        requireValue(
            applied.length < initial.length + 8,
            "远端状态持续变化，请重新核对",
        );
        api.write(action);
        applied.push(action);
        pending = plan();
    }
    return result(pending, applied);
}

const CONTRACT = ".github/issue-management.json";

function main() {
    const { values: opt } = parseArgs({
        options: {
            task: { type: "string" },
            stage: { type: "string" },
            type: { type: "string" },
            evidence: { type: "string" },
            "body-file": { type: "string" },
            "add-label": { type: "string", multiple: true },
            "remove-label": { type: "string", multiple: true },
            "receipt-phase": { type: "string" },
            "receipt-version": { type: "string" },
            "receipt-pr": { type: "string" },
            "receipt-checks": { type: "string" },
            confirm: { type: "string", multiple: true },
            apply: { type: "boolean" },
            lifecycle: { type: "boolean" },
        },
    });
    for (const key of ["task", "stage", "type", "evidence", "body-file"])
        requireValue(opt[key], "缺少 --" + key);
    requireValue((opt.confirm ?? []).every((category) => ["types", "labels", "comments"].includes(category)),
        "--confirm 仅支持 types、labels 或 comments");
    const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
        encoding: "utf8",
    }).trim();
    const contract = JSON.parse(input(path.join(root, CONTRACT)));
    const taskRoot = fs.realpathSync(path.join(root, ".trellis/tasks"));
    const taskFile = fs.realpathSync(path.resolve(opt.task, "task.json"));
    const taskRelative = path.relative(taskRoot, taskFile);
    requireValue(
        !path.isAbsolute(taskRelative) &&
            !taskRelative.startsWith(".." + path.sep),
        "来源任务必须位于当前工作树的 .trellis/tasks 内",
    );
    const meta = JSON.parse(input(taskFile)).meta;
    const { host, full_name: repo } = contract.repository;
    requireValue(
        host === "github.com" && /^[\w.-]+\/[\w.-]+$/.test(repo),
        "仓库身份无效",
    );
    const origin = execFileSync("git", ["remote", "get-url", "origin"], {
        cwd: root,
        encoding: "utf8",
    })
        .trim()
        .replace(/\.git$/, "");
    requireValue(
        [
            `https://${host}/${repo}`,
            `git@${host}:${repo}`,
            `ssh://git@${host}/${repo}`,
        ].includes(origin),
        "origin 与项目合同不符",
    );
    const n = Number(meta?.github_issue);
    requireValue(
        meta?.source_kind === "github_issue" &&
            meta.github_repo === repo &&
            Number.isSafeInteger(n) &&
            n > 0 &&
            meta.github_issue_url === `https://${host}/${repo}/issues/${n}`,
        "任务缺少有效且一致的 GitHub 来源",
    );
    const proof = fs.realpathSync(opt.evidence);
    const relative = path.relative(fs.realpathSync(root), proof);
    requireValue(
        relative &&
            !relative.startsWith(".." + path.sep) &&
            !path.isAbsolute(relative) &&
            input(proof).trim(),
        "阶段证据必须是仓库内非空文件",
    );
    const desired = {
        lifecycle: opt.lifecycle,
        stage: opt.stage,
        type: opt.type,
        body: input(opt["body-file"]),
        add: opt["add-label"],
        remove: opt["remove-label"],
        receipt: opt["receipt-phase"],
        version: opt["receipt-version"],
        prUrl: opt["receipt-pr"],
        checks: opt["receipt-checks"],
        confirmed: opt.confirm,
    };
    function gh(args, payload) {
        const argv = ["api", "--hostname", host, ...args];
        if (payload) argv.push("--input", "-");
        const output = execFileSync("gh", argv, {
            input: payload && JSON.stringify(payload),
            encoding: "utf8",
            maxBuffer: 32 * 1024 * 1024,
        });
        return output.trim() ? JSON.parse(output) : null;
    }
    const base = "repos/" + repo;
    const branch = gh([base]).default_branch;
    const upstream = gh([
        `${base}/contents/${CONTRACT}?ref=${encodeURIComponent(branch)}`,
    ]);
    const paged = (endpoint) => gh(["--paginate", "--slurp", endpoint]).flat();
    const liveTypes = paged(base + "/issue-types?per_page=100");
    checkContract(
        contract,
        JSON.parse(Buffer.from(upstream.content, "base64").toString("utf8")),
        upstream.sha,
        liveTypes,
    );
    const actor = gh(["user"]).login;
    const issue = base + "/issues/" + n;

    const definitions = new Set(
        paged(base + "/labels?per_page=100").map((x) => x.name),
    );
    for (const group of ["stage", "modules", "blockers", "resolution"])
        for (const name of Object.values(contract.labels[group] ?? {}))
            requireValue(definitions.has(name), "仓库缺少受管标签：" + name);
    for (const type of Object.values(contract.types))
        requireValue(liveTypes.some(item => item.name === type), "仓库缺少原生 Issue Type：" + type);
    const read = () => ({
        actor,
        issue: gh([issue]),
        comments: paged(issue + "/comments?per_page=100"),
    });
    function write(a) {
        if (a.kind === "type")
            gh(["--method", "PATCH", issue], { type: a.type });
        else if (a.kind === "label-add")
            gh(["--method", "POST", issue + "/labels"], { labels: [a.label] });
        else if (a.kind === "label-remove")
            gh([
                "--method",
                "DELETE",
                issue + "/labels/" + encodeURIComponent(a.label),
            ]);
        else if (a.kind === "comment-create")
            gh(["--method", "POST", issue + "/comments"], { body: a.body });
        else
            gh(["--method", "PATCH", base + "/issues/comments/" + a.id], {
                body: a.body,
            });
    }
    console.log(
        JSON.stringify(
            {
                repository: repo,
                issue: n,
                defaultBranch: branch,
                contractBlob: upstream.sha,
                evidence: relative,
                ...runSync(contract, desired, { read, write }, opt.apply),
            },
            null,
            2,
        ),
    );
}

if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
    try {
        main();
    } catch (error) {
        console.error("同步未完成：" + error.message);
        process.exitCode = 1;
    }
}
