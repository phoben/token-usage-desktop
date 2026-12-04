#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Ask once, after a finished turn, whether docs/蓝图.md should be updated.

Cursor stop: print {"followup_message": "..."} or {}.
Codex Stop: print {"decision": "block", "reason": "..."} or {}.

The follow-up must not edit the blueprint. A second stop in the same turn
(loop_count > 0, or stop_hook_active) prints {} so the check cannot loop.
"""

from __future__ import annotations

import json
import sys

FOLLOWUP = """【蓝图检查，仅此一次】对照本轮已经发生的改动和 docs/蓝图.md。
只在产品行为、范围、进度、交接或验收口径发生变化时，才认为蓝图需要同步。
若不需要更新，不要输出任何文字，直接结束。
若需要更新，用中文列出拟改条目和原因，并询问是否同步。用户明确同意之前不要修改 docs/蓝图.md，也不要改其他文件。
不要再次发起蓝图检查。"""


def main() -> int:
    raw = sys.stdin.read()
    payload: dict[str, object] = {}
    if raw.strip():
        try:
            loaded = json.loads(raw)
        except json.JSONDecodeError:
            loaded = {}
        if isinstance(loaded, dict):
            payload = loaded
    message = followup_for(payload)
    if message is None:
        sys.stdout.write("{}\n")
        return 0
    if is_codex(payload):
        body = {"decision": "block", "reason": message}
    else:
        body = {"followup_message": message}
    sys.stdout.write(json.dumps(body, ensure_ascii=False) + "\n")
    return 0


def followup_for(payload: dict[str, object]) -> str | None:
    status = payload.get("status")
    if status in {"aborted", "error"}:
        return None
    loop_count = payload.get("loop_count")
    if isinstance(loop_count, int) and loop_count > 0:
        return None
    if payload.get("stop_hook_active") is True:
        return None
    return FOLLOWUP


def is_codex(payload: dict[str, object]) -> bool:
    return "stop_hook_active" in payload or "turn_id" in payload


if __name__ == "__main__":
    raise SystemExit(main())
