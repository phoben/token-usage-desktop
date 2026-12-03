#!/usr/bin/env python3
"""只读发现目标项目的 workflow；首轮仅输出一级标题导语和首个二级章节。"""
from __future__ import annotations

import argparse
import contextlib
import importlib
import io
import json
from pathlib import Path
import re
import sys

sys.dont_write_bytecode = True


def summary(path: Path) -> dict:
    """流式读取摘要，跳过 frontmatter、HTML 注释和围栏内的伪标题。"""
    title = section = None
    intro, body = [], []
    fence = None
    comment = False
    frontmatter = False
    with path.open(encoding="utf-8-sig") as stream:
        for number, raw in enumerate(stream):
            line = raw.rstrip("\r\n")
            if number == 0 and line.strip() == "---":
                frontmatter = True
                continue
            if frontmatter:
                if line.strip() in {"---", "..."}:
                    frontmatter = False
                continue
            if fence:
                if re.match(r"^ {0,3}" + re.escape(fence[0]) + "{" + str(fence[1]) + r",}\s*$", line):
                    fence = None
                if title:
                    (body if section else intro).append(line)
                continue
            # 围栏内的注释只是代码文字，不应吞掉围栏外的真实章节。
            if not comment:
                opening = re.match(r"^ {0,3}(`{3,}|~{3,})", line)
                if opening:
                    fence = (opening[1][0], len(opening[1]))
                    if title:
                        (body if section else intro).append(line)
                    continue
            visible = ""
            rest = line
            while rest:
                if comment:
                    end = rest.find("-->")
                    if end < 0:
                        break
                    rest, comment = rest[end + 3:], False
                else:
                    start = rest.find("<!--")
                    if start < 0:
                        visible += rest
                        break
                    visible += rest[:start]
                    rest, comment = rest[start + 4:], True
            heading = re.match(r"^ {0,3}(#{1,2})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$", visible)
            if heading:
                level, text = len(heading[1]), heading[2]
                if level == 1:
                    if title:
                        break
                    title = text
                    continue
                if title:
                    if section:
                        break
                    section = text
                    continue
            if title:
                (body if section else intro).append(visible)
    return {"title": title, "intro": "\n".join(intro).strip(),
            "first_section": section, "content": "\n".join(body).strip()}


def discover(root: Path, platform: str | None = None) -> dict:
    """复用目标仓库原生解析器，不维护第二套任务／个人／团队优先级。"""
    scripts = root / ".trellis/scripts"
    if not (scripts / "common/workflow_selection.py").is_file():
        raise ValueError("缺少原生 workflow_selection.py，请先核实 Trellis 安装")
    sys.path.insert(0, str(scripts))
    selection = importlib.import_module("common.workflow_selection")
    if Path(selection.__file__).resolve() != (scripts / "common/workflow_selection.py").resolve():
        raise ValueError("已加载其他仓库的 Trellis 模块，请在独立进程中运行")
    warnings = io.StringIO()
    with contextlib.redirect_stderr(warnings):
        effective = selection.resolve_workflow_md(root, platform=platform)
        default = selection.workflow_md_for_task(root, None)
    global_file = root / ".trellis/workflow.md"
    paths = {global_file, default, effective}
    paths.update((root / ".trellis/workflows").glob("*.md"))
    candidates = []
    diagnostics = warnings.getvalue().splitlines()
    for path in sorted(paths, key=str):
        resolved = path.resolve()
        if not resolved.is_relative_to(root):
            diagnostics.append("忽略仓库外文件：" + path.as_posix())
            continue
        relative = path.relative_to(root).as_posix()
        item = {"path": relative, "effective": path == effective,
                "default": path == default, "global": path == global_file,
                "available": path.is_file(),
                "selectable_id": path.stem if path.parent.name == "workflows" and
                selection.WORKFLOW_ID_RE.fullmatch(path.stem) else None}
        if item["available"]:
            try:
                item.update(summary(path))
                if not item["title"] or not item["first_section"]:
                    diagnostics.append(relative + " 缺少真实一级／二级标题，需有限补读")
            except (OSError, UnicodeError) as exc:
                item.update(available=False, error=str(exc))
        candidates.append(item)
    return {"root": str(root), "effective": effective.relative_to(root).as_posix(),
            "default": default.relative_to(root).as_posix(), "candidates": candidates,
            "diagnostics": diagnostics,
            "template_discovery": "另运行实际 trellis workflow --list；模板不等于已安装的本地变体"}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True, help="目标仓库根目录")
    parser.add_argument("--platform", help="实际会话平台；省略时沿用原生环境识别")
    args = parser.parse_args()
    try:
        result = discover(args.root.resolve(), args.platform)
    except (ValueError, ImportError, OSError) as exc:
        print(json.dumps({"error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 2
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
