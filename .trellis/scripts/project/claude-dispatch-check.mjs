import { createReadStream, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { effectiveWorkflow } from "./agent-dispatch-check.mjs";

const roleNames = ["trellis-research", "trellis-implement", "trellis-check", "trellis-retrospective"];
const effortLevels = ["low", "medium", "high", "xhigh", "max"];
const aliases = ["haiku", "sonnet", "opus", "fable"];
const read = (file) => readFileSync(file, "utf8").replace(/^\uFEFF/, "").replaceAll("\r\n", "\n");

function requireThat(ok, message) {
    if (!ok) throw new Error(message);
}

function contained(root, file) {
    const rel = relative(root, file);
    return rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
}

function projectFile(root, name) {
    const file = realpathSync(resolve(root, name));
    requireThat(contained(root, file), "路径不属于当前项目：" + name);
    return file;
}

export function verifyClaudeRequest(root, task, step, options = {}) {
    root = realpathSync(root);
    const taskDir = realpathSync(resolve(root, task));
    const taskRoot = realpathSync(resolve(root, ".trellis/tasks"));
    requireThat(contained(root, taskDir) && contained(taskRoot, taskDir) && taskDir !== taskRoot,
        "需要当前项目的真实任务或档案路径");
    const taskRef = relative(root, taskDir).split(sep).join("/");
    const taskData = JSON.parse(read(projectFile(root, taskRef + "/task.json")));
    requireThat(typeof taskData.id === "string" && taskData.id.trim(), "任务标识缺失");
    const workflow = effectiveWorkflow(root, taskRef);
    const body = read(projectFile(root, workflow));
    const section = body.match(/^### Claude Code 阶段模型配置\s*\n([\s\S]*?)(?=^#{1,3} |^\[\/Claude Code\]|(?![\s\S]))/m);
    requireThat(section, "当前生效 workflow 未定义 Claude Code 阶段模型");
    const rows = section[1].split("\n")
        .filter((line) => /^\|\s*\d+\.\d+\s*\|/.test(line))
        .map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()))
        .filter(([number]) => number === step);
    requireThat(rows.length === 1, "该步骤的 Claude Code 配置缺失或重复：" + step);
    const [, role, defaultModel, defaultEffort] = rows[0];
    const model = options.model ?? defaultModel;
    const effort = options.effort ?? defaultEffort;
    requireThat(aliases.includes(model) && effortLevels.includes(effort), "Claude 模型别名或强度无效");
    if (model !== defaultModel || effort !== defaultEffort) {
        requireThat(options.approval && options.quote && options.quote.includes(model) && options.quote.includes(effort) &&
            read(projectFile(root, options.approval)).includes(options.quote),
        "模型或强度的覆盖缺少本轮可回读批准依据");
    }
    requireThat(role === "主会话" || roleNames.includes(role), "Claude Code 原生角色无效");
    if (role !== "主会话") {
        const roleFile = read(projectFile(root, ".claude/agents/" + role + ".md"));
        const metadata = roleFile.match(/^---\n([\s\S]*?)\n---(?:\n|$)/)?.[1];
        requireThat(metadata?.split("\n").includes("name: " + role), "Claude Code 原生角色声明不符");
    }
    return { workflow, task: taskRef, step, role, model, effort, actualVerified: false };
}

// 仅读取本机 Claude 原生记录中的匹配元数据，输出不包含对话正文。
export async function verifyClaudeTranscript(root, expected, options) {
    const projects = realpathSync(resolve(options.configDir ?? process.env.CLAUDE_CONFIG_DIR ?? resolve(homedir(), ".claude"), "projects"));
    const transcript = realpathSync(resolve(root, options.receipt));
    requireThat(contained(projects, transcript) && transcript.endsWith(".jsonl"),
        "回执须来自 Claude 的 projects 会话目录");
    requireThat(/^[\w-]+$/.test(options.session ?? "") && Number.isFinite(Date.parse(options.since)),
        "须指定父会话和本轮派发或主会话验证起始时间");
    const child = expected.role !== "主会话";
    if (child) {
        requireThat(/^[\w-]+$/.test(options.agentId ?? "") &&
            transcript.endsWith(sep + options.session + sep + "subagents" + sep + `agent-${options.agentId}.jsonl`),
        "子代理记录路径与本轮父会话或 Agent 身份不同");
    } else {
        requireThat(transcript.endsWith(sep + options.session + ".jsonl"), "主会话记录路径与本轮会话不同");
    }
    const lines = createInterface({ input: createReadStream(transcript, { encoding: "utf8" }), crlfDelay: Infinity });
    const models = new Set();
    let taskVerified = !child;
    for await (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        if (event.sessionId !== options.session || !event.cwd || resolve(event.cwd) !== resolve(root) ||
            !(Date.parse(event.timestamp) >= Date.parse(options.since))) continue;
        if (child && event.type === "user") {
            const content = event.message?.content;
            const text = Array.isArray(content) ? content.filter((part) => part.type === "text")
                .map((part) => part.text).join("\n") : content;
            // 原生 Claude 钩子会把子代理原始请求放在 Your Task 段落。
            const taskLine = typeof text === "string" ?
                text.match(/^Active task: ([^\r\n]+)/)?.[1] ??
                    text.match(/^## Your Task\r?\n\r?\nActive task: ([^\r\n]+)/m)?.[1] : null;
            if (taskLine && resolve(root, taskLine.trim()) === resolve(root, expected.task)) taskVerified = true;
        }
        if (event.type !== "assistant" || event.isApiErrorMessage || !event.message?.model ||
            event.message.model === "<synthetic>") continue;
        if (child && (event.agentId !== options.agentId || event.attributionAgent !== expected.role)) continue;
        requireThat(event.effort === expected.effort &&
            event.message.model.startsWith("claude-" + expected.model + "-"),
        "宿主实际型号或强度与工作流要求不一致，或记录字段不足");
        models.add(event.message.model);
    }
    requireThat(taskVerified && models.size === 1, "无法从本轮宿主记录确认任务、角色或唯一实际型号");
    return { ...expected, actualVerified: true, actualModel: [...models][0] };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
    try {
        const { values } = parseArgs({ options: {
            root: { type: "string" }, task: { type: "string" }, step: { type: "string" },
            model: { type: "string" }, effort: { type: "string" }, approval: { type: "string" }, quote: { type: "string" },
            receipt: { type: "string" }, session: { type: "string" }, since: { type: "string" },
            "agent-id": { type: "string" },
        } });
        requireThat(values.task && values.step, "需要 --task 和 --step");
        const root = realpathSync(values.root ?? process.cwd());
        const expected = verifyClaudeRequest(root, values.task, values.step, values);
        const result = values.receipt ?
            await verifyClaudeTranscript(root, expected, { ...values, agentId: values["agent-id"] }) : expected;
        console.log(JSON.stringify(result, null, 2));
    } catch (error) {
        console.error("Claude 派发核验失败：" + error.message);
        process.exitCode = 1;
    }
}
