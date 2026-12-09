#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Adapter bridging Antigravity lifecycle hooks to the project's existing Trellis/Codex hooks.

Antigravity executes hooks with CWD set to `.agents/` and uses camelCase JSON
payloads and Antigravity-specific output schemas (`injectSteps`, `decision`).
This adapter translates payloads to/from `.codex/hooks/*.py` and
`scripts/blueprint-stop-hook.py` without duplicating their logic.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

if sys.platform.startswith("win"):
    import io as _io

    for _name in ("stdin", "stdout", "stderr"):
        _stream = getattr(sys, _name, None)
        if _stream is not None and hasattr(_stream, "reconfigure"):
            try:
                _stream.reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass

REPO_ROOT = Path(__file__).resolve().parents[2]


def _read_stdin_json() -> dict:
    raw = sys.stdin.read()
    if not raw.strip():
        return {}
    try:
        data = json.loads(raw)
        return data if isinstance(data, dict) else {}
    except json.JSONDecodeError:
        return {}


def _run_target(rel_script: str, payload: dict, extra_env: dict[str, str] | None = None) -> dict:
    script_path = REPO_ROOT / rel_script
    if not script_path.is_file():
        return {}
    env = os.environ.copy()
    env["PYTHONUTF8"] = "1"
    if extra_env:
        env.update(extra_env)
    proc = subprocess.run(
        [sys.executable, "-X", "utf8", str(script_path)],
        input=json.dumps(payload, ensure_ascii=False),
        text=True,
        encoding="utf-8",
        errors="replace",
        capture_output=True,
        cwd=str(REPO_ROOT),
        env=env,
        check=False,
    )
    out = proc.stdout.strip()
    if not out:
        return {}
    try:
        parsed = json.loads(out)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


def _workspace_cwd(agy: dict) -> str:
    cwd = agy.get("cwd")
    if isinstance(cwd, str) and cwd.strip():
        return cwd
    paths = agy.get("workspacePaths")
    if isinstance(paths, list) and paths and isinstance(paths[0], str):
        return paths[0]
    return str(REPO_ROOT)


def _extract_file_path(tool_args: dict) -> str:
    for key in ("Path", "TargetFile", "file_path", "path"):
        val = tool_args.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    return ""


def _to_inject_steps(text: str) -> dict:
    if not text.strip():
        return {}
    return {
        "injectSteps": [
            {
                "systemMessage": {
                    "systemMessage": text,
                }
            }
        ]
    }


def handle_session_start(agy: dict) -> dict:
    cwd = _workspace_cwd(agy)
    res = _run_target(
        ".codex/hooks/session-start.py",
        {
            "session_id": agy.get("conversationId", ""),
            "cwd": cwd,
            "hook_event_name": "SessionStart",
        },
        extra_env={"GEMINI_PROJECT_DIR": cwd},
    )
    ctx = res.get("hookSpecificOutput", {}).get("additionalContext", "")
    return _to_inject_steps(ctx) if isinstance(ctx, str) else {}


def handle_workflow_state(agy: dict) -> dict:
    cwd = _workspace_cwd(agy)
    res = _run_target(
        ".codex/hooks/inject-workflow-state.py",
        {
            "session_id": agy.get("conversationId", ""),
            "cwd": cwd,
            "prompt": agy.get("lastUserInput", ""),
            "hook_event_name": "UserPromptSubmit",
        },
        extra_env={"GEMINI_PROJECT_DIR": cwd},
    )
    ctx = res.get("hookSpecificOutput", {}).get("additionalContext", "")
    return _to_inject_steps(ctx) if isinstance(ctx, str) else {}


def handle_spec_inject(agy: dict) -> dict:
    cwd = _workspace_cwd(agy)
    tool_call = agy.get("toolCall") if isinstance(agy.get("toolCall"), dict) else {}
    tool_args = tool_call.get("args") if isinstance(tool_call.get("args"), dict) else {}
    file_path = _extract_file_path(tool_args)
    if not file_path:
        return {"decision": "allow"}

    res = _run_target(
        ".codex/hooks/inject-spec-context.py",
        {
            "session_id": agy.get("conversationId", ""),
            "cwd": cwd,
            "hook_event_name": "PreToolUse",
            "tool_name": "Edit",
            "tool_input": {"file_path": file_path},
        },
        extra_env={"GEMINI_PROJECT_DIR": cwd},
    )
    hook_out = res.get("hookSpecificOutput")
    if not isinstance(hook_out, dict):
        return {"decision": "allow"}

    ctx = hook_out.get("additionalContext", "")
    if hook_out.get("permissionDecision") == "deny" and isinstance(ctx, str) and ctx.strip():
        return {"decision": "deny", "reason": ctx}
    return {"decision": "allow"}


def handle_blueprint_stop(agy: dict) -> dict:
    if agy.get("continuationActive") is True:
        return {}
    reason = agy.get("terminationReason", "")
    status = "completed"
    if reason == "USER_CANCELED":
        status = "aborted"
    elif reason == "ERROR":
        status = "error"

    res = _run_target(
        "scripts/blueprint-stop-hook.py",
        {
            "status": status,
            "stop_hook_active": bool(agy.get("continuationActive")),
        },
    )
    msg = res.get("followup_message") or res.get("reason")
    if isinstance(msg, str) and msg.strip():
        return {"decision": "continue", "reason": msg}
    return {}


HANDLERS = {
    "session-start": handle_session_start,
    "workflow-state": handle_workflow_state,
    "spec-inject": handle_spec_inject,
    "blueprint-stop": handle_blueprint_stop,
}


def main() -> int:
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    handler = HANDLERS.get(mode)
    if handler is None:
        sys.stdout.write("{}\n")
        return 0
    agy_payload = _read_stdin_json()
    try:
        out = handler(agy_payload)
    except Exception:
        out = {}
    sys.stdout.write(json.dumps(out, ensure_ascii=False) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
