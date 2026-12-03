#!/usr/bin/env python3
"""原生 Trellis 集成验证；不替代真实 Agent 冷启动验收。

运行：python -X utf8 .trellis/scripts/project/test_issue_management.py
可选：--toolkit-root <yg-toolkit源仓库>，检查项目重复初始化计划。
默认按项目原生状态 hook 的实际注册选择平台，可用 --platform 显式指定。
已注册但缺失脚本属于失败；未启用的平台不会被伪造安装或计为通过。
保护基线默认读取当前测试轮次的 .tmp/issue-management-tests/protected-baseline.json，
可用 --protected-baseline 指向另一个已经审核的基线；不自动重新生成基线。
所有 Task、指针和测试配置仅写系统临时项目；真实项目只读。
"""
from __future__ import annotations

import argparse
import contextlib
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import uuid
from pathlib import Path


SETTINGS = None
PROFILES = ()
STATUSES = ("no_task", "planning", "in_progress", "completed")
PROCESS_RECORDS: list[dict] = []
HOOK_SCENARIOS: list[dict] = []
PHASE_SCENARIOS: list[dict] = []
PROTECTED_COUNT = 0


def configured_profiles(root: Path, requested: str) -> tuple:
    """从注册配置识别原生状态 hook，不根据目录残留推断平台已启用。"""
    registered = {}
    for platform, rel in (("codex", ".codex/hooks.json"), ("claude", ".claude/settings.json")):
        config = root / rel
        data = json.loads(config.read_text(encoding="utf-8-sig")) if config.exists() else {}
        commands = [
            hook.get("command", "")
            for group in data.get("hooks", {}).get("UserPromptSubmit", [])
            for hook in group.get("hooks", [])
        ]
        registered[platform] = any("inject-workflow-state.py" in command for command in commands)
    selected = [name for name, enabled in registered.items() if enabled] if requested == "auto" else (["codex", "claude"] if requested == "all" else [requested])
    if not selected:
        raise AssertionError("没有注册可验证的 Trellis 原生状态 hook")
    profiles = []
    for platform in selected:
        if not registered[platform]:
            raise AssertionError(f"指定平台尚未注册原生状态 hook：{platform}")
        script = root / f".{platform}/hooks/inject-workflow-state.py"
        if not script.is_file():
            raise AssertionError(f"已注册的原生状态 hook 脚本缺失：{script}")
        profiles.extend(((platform, "auto"), (platform, "inline")) if platform == "codex" else ((platform, "auto"),))
    return tuple(profiles)


def child_environment(context: str) -> dict:
    env = os.environ.copy()
    for key in (
        "TRELLIS_HOOKS", "TRELLIS_DISABLE_HOOKS", "DSH_TRELLIS_CONTEXT_ID",
        "DSH_SHELL", "ZCODE_PROJECT_DIR", "CURSOR_PROJECT_DIR", "CODEBUDDY_PROJECT_DIR",
        "FACTORY_PROJECT_DIR", "GEMINI_PROJECT_DIR", "QODER_PROJECT_DIR",
        "KIRO_PROJECT_DIR", "COPILOT_PROJECT_DIR", "TRAE_PROJECT_DIR", "CLAUDE_PROJECT_DIR",
    ):
        env.pop(key, None)
    env["TRELLIS_CONTEXT_ID"] = context
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    env["PYTHONUTF8"] = "1"
    return env


def run(kind: str, argv: list[str], root: Path, env: dict | None = None, payload=None):
    result = subprocess.run(
        argv, cwd=root, env=env, input=json.dumps(payload) if payload is not None else None,
        text=True, encoding="utf-8", capture_output=True, timeout=40,
    )
    record = {"kind": kind, "returncode": result.returncode, "argv": argv}
    if kind.startswith("native-"):
        record.update(stdout=result.stdout, stderr=result.stderr)
    PROCESS_RECORDS.append(record)
    if result.returncode != 0:
        raise AssertionError(f"{kind} failed ({result.returncode}): {result.stderr}\n{result.stdout}")
    return result


def write(root: Path, rel: str, value):
    file = root / rel
    file.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(value, ensure_ascii=False) if isinstance(value, dict) else value
    file.write_text(text, encoding="utf-8", newline="\n")
    return file


def block(text: str, status: str) -> str | None:
    match = re.search(
        r"\[workflow-state:" + re.escape(status) + r"\]\s*\n(.*?)\n\s*\[/workflow-state:" + re.escape(status) + r"\]",
        text, re.S,
    )
    return match.group(1).strip() if match else None


def trellis_managed(text: str) -> str:
    start = text.index("<!-- TRELLIS:START -->")
    end = text.index("<!-- TRELLIS:END -->", start) + len("<!-- TRELLIS:END -->")
    return text[start:end].replace("\r\n", "\n")


class NativeIssueIntegration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.root = SETTINGS.root.resolve()
        cls.resources = contextlib.ExitStack()
        cls.global_bytes = (cls.root / ".trellis/workflow.md").read_bytes()
        cls.variants = sorted((cls.root / ".trellis/workflows").glob("*.md"))
        cls.sources = [("global", cls.root / ".trellis/workflow.md")] + [(p.stem, p) for p in cls.variants]
        if not cls.variants:
            raise AssertionError("本轮要求至少一个已接入的真实本地变体")

    @classmethod
    def tearDownClass(cls):
        cls.resources.close()

    def fixture(self) -> Path:
        directory = tempfile.TemporaryDirectory(prefix="native-issue-integration-")
        root = Path(directory.name).resolve()
        self.assertEqual(root.parent, Path(tempfile.gettempdir()).resolve())
        self.resources.callback(directory.cleanup)
        shutil.copytree(
            self.root / ".trellis/scripts/common", root / ".trellis/scripts/common",
            ignore=shutil.ignore_patterns("__pycache__", "*.pyc"),
        )
        shutil.copy2(self.root / ".trellis/scripts/get_context.py", root / ".trellis/scripts/get_context.py")
        for platform in dict.fromkeys(platform for platform, _ in PROFILES):
            rel = f".{platform}/hooks/inject-workflow-state.py"
            destination = root / rel
            destination.parent.mkdir(parents=True)
            shutil.copy2(self.root / rel, destination)
            self.assertEqual(hashlib.sha256(destination.read_bytes()).digest(), hashlib.sha256((self.root / rel).read_bytes()).digest())
        write(root, ".trellis/workflow.md", self.global_bytes.decode("utf-8"))
        for variant in self.variants:
            write(root, f".trellis/workflows/{variant.name}", variant.read_text(encoding="utf-8"))
        write(root, ".trellis/workflows/native_global_fixture.md", self.global_bytes.decode("utf-8"))
        write(root, ".trellis/.developer", "name=native-integration\n")
        return root

    def test_hooks_and_scoped_selection(self):
        probe = (
            'import sys,json;from pathlib import Path;r=Path(sys.argv[1]);'
            'sys.path.insert(0,str(r/".trellis/scripts"));'
            'from common.active_task import resolve_active_task;'
            'from common.workflow_selection import resolve_workflow_md;'
            'd=json.loads(sys.argv[3]);a=resolve_active_task(r,d,sys.argv[2]);'
            'w=resolve_workflow_md(r,d,sys.argv[2]);'
            'print(json.dumps({"task":a.task_path,"workflow":w.relative_to(r).as_posix()}))'
        )
        for name, source in self.sources:
            expected_text = source.read_text(encoding="utf-8")
            for platform, mode in PROFILES:
                root = self.fixture()
                context = "native_integration_" + uuid.uuid4().hex
                env = child_environment(context)
                pointer = root / ".trellis/.runtime/sessions" / f"{context}.json"
                task_ref = ".trellis/tasks/existing-fixture"
                for status in STATUSES:
                    with self.subTest(workflow=name, platform=platform, mode=mode, status=status):
                        chosen = None if name == "global" else name
                        expected_path = ".trellis/workflow.md" if chosen is None else f".trellis/workflows/{chosen}.md"
                        config = f"codex:\n  dispatch_mode: {mode}\n"
                        task_file = root / task_ref / "task.json"
                        if status != "no_task":
                            # 使用相反的团队默认，证明任务 pin 没有被本次异源请求覆盖。
                            pin = "native_global_fixture" if name == "global" else name
                            other = self.variants[0].stem if name == "global" else "native_global_fixture"
                            config += f"default_workflow: {other}\n"
                            write(root, task_ref + "/task.json", {
                                "id": "existing-fixture", "status": status, "workflow": pin,
                                "meta": {"source_kind": "github_issue", "github_repo": "example/project", "github_issue": "12", "github_issue_url": "https://github.com/example/project/issues/12"},
                            })
                            write(root, pointer.relative_to(root).as_posix(), {"current_task": task_ref})
                            expected_path = f".trellis/workflows/{pin}.md"
                        elif chosen:
                            config += f"default_workflow: {chosen}\n"
                        write(root, ".trellis/config.yaml", config)
                        pointer_before = pointer.read_bytes() if pointer.exists() else None
                        task_before = task_file.read_bytes() if task_file.exists() else None
                        payload = {"cwd": str(root), "session_id": context, "prompt": "#999", "hook_event_name": "UserPromptSubmit"}
                        result = run("native-hook", [sys.executable, "-B", f".{platform}/hooks/inject-workflow-state.py"], root, env, payload)
                        output = json.loads(result.stdout)
                        self.assertEqual(set(output), {"hookSpecificOutput"})
                        self.assertEqual(output["hookSpecificOutput"]["hookEventName"], "UserPromptSubmit")
                        injected = output["hookSpecificOutput"]["additionalContext"]
                        key = status + "-inline" if platform == "codex" and mode == "inline" else status
                        expected_body = block(expected_text, key) or block(expected_text, status)
                        self.assertIsNotNone(expected_body)
                        self.assertIn(expected_body, injected)
                        if status == "no_task":
                            self.assertIn("Status: no_task", injected)
                            self.assertIn("Issue 前置处理优先于通用建任务询问", injected)
                            self.assertIn("展示清单与推荐", injected)
                            self.assertEqual("<trellis-bootstrap>" in injected, platform == "codex")
                        else:
                            self.assertIn(f"Task: existing-fixture ({status})", injected)
                            self.assertIn("异源", injected)
                            self.assertIn("worktree", injected)
                            self.assertNotIn("Status: no_task", injected)
                            self.assertNotIn("<trellis-bootstrap>", injected)
                        if platform == "codex":
                            self.assertIn(f"<codex-mode>{mode}:", injected)
                        parsed = run("native-selection", [sys.executable, "-B", "-c", probe, str(root), platform, json.dumps(payload)], root, env)
                        selection = json.loads(parsed.stdout)
                        self.assertEqual(selection["workflow"], expected_path)
                        self.assertEqual(selection["task"], None if status == "no_task" else task_ref)
                        self.assertEqual(pointer.read_bytes() if pointer.exists() else None, pointer_before)
                        self.assertEqual(task_file.read_bytes() if task_file.exists() else None, task_before)
                        HOOK_SCENARIOS.append({"workflow": name, "platform": platform, "dispatch_mode": mode, "status": status, "selected": expected_path, "pointer_unchanged": True})

    def test_global_phase_index_and_fourteen_steps(self):
        baseline = SETTINGS.workflow_baseline.read_text(encoding="utf-8") if SETTINGS.workflow_baseline else run("git-head-workflow", ["git", "show", "HEAD:.trellis/workflow.md"], self.root).stdout
        step_pattern = r"^####\s+(\d+\.\d+)\b"
        expected = re.findall(step_pattern, baseline, re.M)
        actual = re.findall(step_pattern, self.global_bytes.decode("utf-8"), re.M)
        self.assertEqual(len(expected), 14)
        self.assertEqual(actual, expected)
        indexes = {}
        for platform, mode in PROFILES:
            root = self.fixture()
            write(root, ".trellis/config.yaml", f"codex:\n  dispatch_mode: {mode}\n")
            env = child_environment("native_phase_" + uuid.uuid4().hex)
            command = [sys.executable, "-B", ".trellis/scripts/get_context.py", "--mode", "phase", "--platform", platform]
            result = run("native-phase", command, root, env)
            self.assertTrue(result.stdout.startswith("## Phase Index"))
            self.assertNotIn("[workflow-state:", result.stdout)
            indexes[(platform, mode)] = result.stdout
            PHASE_SCENARIOS.append({"platform": platform, "mode": mode, "step": "index"})
            for step in expected:
                result = run("native-phase", command + ["--step", step], root, env)
                headings = re.findall(step_pattern, result.stdout, re.M)
                self.assertEqual(headings, [step])
                self.assertGreater(len(result.stdout.splitlines()), 2)
                PHASE_SCENARIOS.append({"platform": platform, "mode": mode, "step": step})
        # 平台派发分支位于 Phase Index；2.1 本身是各模式共享的行为规范。
        if ("codex", "auto") in PROFILES:
            auto = indexes[("codex", "auto")]
            inline = indexes[("codex", "inline")]
            self.assertIn("主会话派发 trellis-research / trellis-implement / trellis-check", auto)
            self.assertNotIn("主会话按 trellis-before-dev", auto)
            self.assertIn("主会话按 trellis-before-dev", inline)
            self.assertNotIn("主会话派发 trellis-research / trellis-implement / trellis-check", inline)

    def test_managed_agents_block_matches_head(self):
        original = run("git-head-agents", ["git", "show", "HEAD:AGENTS.md"], self.root).stdout
        current = (self.root / "AGENTS.md").read_text(encoding="utf-8")
        self.assertEqual(trellis_managed(current), trellis_managed(original))

    def test_protected_baseline_hashes(self):
        global PROTECTED_COUNT
        baseline = json.loads(SETTINGS.protected_baseline.read_text(encoding="utf-8"))
        self.assertIsInstance(baseline, dict)
        self.assertGreater(len(baseline), 0)
        for rel, expected in baseline.items():
            with self.subTest(protected_file=rel):
                file = (self.root / rel).resolve()
                self.assertTrue(file.is_relative_to(self.root))
                self.assertTrue(file.is_file(), rel)
                self.assertEqual(hashlib.sha256(file.read_bytes()).hexdigest(), expected, rel)
        PROTECTED_COUNT = len(baseline)

    def test_repeat_initialization_has_no_changes(self):
        if SETTINGS.toolkit_root is None:
            self.skipTest("未提供可选 --toolkit-root，不把缺失依赖冒充重复初始化通过")
        script = SETTINGS.toolkit_root.resolve() / "plugins/yg-toolkit/skills/issue-triage/scripts/issue-tools.mjs"
        self.assertTrue(script.is_file())
        contract = self.root / ".github/issue-management.json"
        self.assertTrue(contract.is_file())
        result = run("toolkit-repeat-plan", ["node", str(script), "plan-init", "--root", str(self.root), "--contract", str(contract)], self.root)
        plan = json.loads(result.stdout)
        self.assertEqual(plan["changes"], [])
        self.assertEqual(Path(plan["root"]).resolve(), self.root)


def main() -> int:
    global SETTINGS, PROFILES
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[3])
    parser.add_argument("--platform", choices=("auto", "codex", "claude", "all"), default="auto", help="默认仅验证实际注册的平台，显式指定未启用平台会失败")
    parser.add_argument("--workflow-baseline", type=Path, help="迁移未提交时指定已审核的源流程基线，默认使用目标 HEAD")
    parser.add_argument("--toolkit-root", type=Path)
    parser.add_argument("--protected-baseline", type=Path)
    parser.add_argument("--report-dir", type=Path)
    SETTINGS = parser.parse_args()
    SETTINGS.root = SETTINGS.root.resolve()
    PROFILES = configured_profiles(SETTINGS.root, SETTINGS.platform)
    SETTINGS.protected_baseline = SETTINGS.protected_baseline or SETTINGS.root / ".tmp/issue-management-tests/protected-baseline.json"
    report_dir = SETTINGS.report_dir or SETTINGS.root / ".tmp/issue-management-tests"
    report_dir.mkdir(parents=True, exist_ok=True)
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(NativeIssueIntegration)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    summary = {
        "tests": result.testsRun, "failures": len(result.failures), "errors": len(result.errors), "skipped": len(result.skipped),
        "native_processes": sum(r["kind"].startswith("native-") for r in PROCESS_RECORDS),
        "other_processes": sum(not r["kind"].startswith("native-") for r in PROCESS_RECORDS),
        "hook_scenarios": HOOK_SCENARIOS, "phase_scenarios": PHASE_SCENARIOS, "protected_files": PROTECTED_COUNT,
        "agent_cold_start_validated": False,
        "profiles": [{"platform": platform, "mode": mode} for platform, mode in PROFILES],
    }
    (report_dir / "native-processes.jsonl").write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in PROCESS_RECORDS), encoding="utf-8")
    (report_dir / "native-summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in summary.items() if k not in ("hook_scenarios", "phase_scenarios")}, ensure_ascii=True))
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    raise SystemExit(main())
