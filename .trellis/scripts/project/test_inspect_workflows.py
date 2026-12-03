#!/usr/bin/env python3
"""验证 workflow 摘要边界及原生选择语义；所有状态写入仅发生在临时夹具。"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[3]
TOOL = ROOT / '.trellis/scripts/project/inspect-workflows.py'
spec = importlib.util.spec_from_file_location('inspect_workflows_under_test', TOOL)
tool = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tool)
PROCESSES = []


def snapshot(root: Path) -> dict:
    return {p.relative_to(root).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in root.rglob('*') if p.is_file()}


def isolated_environment(context: str | None) -> dict:
    """只清理本轮子进程的会话身份，不修改主进程或用户配置。"""
    prefixes = ('TRELLIS_', 'DSH_', 'CODEX_', 'CLAUDE_', 'CURSOR_', 'GEMINI_',
                'QODER_', 'KIRO_', 'COPILOT_', 'ZCODE_', 'SNOW_')
    env = {k: v for k, v in os.environ.items() if not k.startswith(prefixes)}
    env['PYTHONDONTWRITEBYTECODE'] = '1'
    env['PYTHONUTF8'] = '1'
    if context:
        env['TRELLIS_CONTEXT_ID'] = context
    return env


class WorkflowSummary(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='clue-workflow-summary-')
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        shutil.copytree(ROOT / '.trellis/scripts/common', self.root / '.trellis/scripts/common',
                        ignore=shutil.ignore_patterns('__pycache__', '*.pyc'))
        self.write('.trellis/scripts/project/inspect-workflows.py', TOOL.read_text(encoding='utf-8'))
        self.write('.trellis/workflow.md', '# 全局流程\n\n全局导语。\n\n## 适用场景\n\n全局范围。\n\n## 后续步骤\n\n不得进入摘要。\n')
        self.write('.trellis/.developer', 'name=summary-fixture\n')
        self.write('.trellis/config.yaml', '# 暂无个人或团队选择\n')
        self.write('.trellis/.template-hashes.json', {'fixture': '只读收据'})
        for name in ('team', 'personal', 'pinned'):
            self.write(f'.trellis/workflows/{name}.md', f'# {name}\n\n导语。\n\n## 适用场景\n\n{name} 场景。\n\n## 后续\n不读。\n')

    def write(self, path: str, content):
        destination = self.root / path
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(content if isinstance(content, str) else json.dumps(content, ensure_ascii=False, indent=2), encoding='utf-8')
        return destination

    def run_readonly(self, kind: str, command: list[str], context='summary_context'):
        before = snapshot(self.root)
        result = subprocess.run(command, cwd=self.root, env=isolated_environment(context),
                                capture_output=True, text=True, encoding='utf-8', timeout=30)
        after = snapshot(self.root)
        PROCESSES.append({'kind': kind, 'command': command, 'exit_code': result.returncode,
                          'stdout': result.stdout, 'stderr': result.stderr,
                          'fixture_unchanged': before == after})
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(before, after, '摘要或原生解析器改变了夹具文件、Task、runtime 或收据')
        return json.loads(result.stdout)

    def discover(self, context='summary_context'):
        return self.run_readonly('summary-cli', [sys.executable, '-X', 'utf8', '-B',
                                 '.trellis/scripts/project/inspect-workflows.py', '--root', str(self.root),
                                 '--platform', 'codex'], context)

    def native(self, context='summary_context'):
        code = ('import json,sys;from pathlib import Path;root=Path(sys.argv[1]);'
                'sys.path.insert(0,str(root/".trellis/scripts"));'
                'from common.workflow_selection import resolve_workflow_md,workflow_md_for_task;'
                'print(json.dumps({"effective":resolve_workflow_md(root,platform="codex").relative_to(root).as_posix(),'
                '"default":workflow_md_for_task(root,None).relative_to(root).as_posix()}))')
        return self.run_readonly('native-resolver', [sys.executable, '-X', 'utf8', '-B', '-c', code, str(self.root)], context)

    def activate(self, workflow='pinned', context='summary_context'):
        self.write('.trellis/tasks/current/task.json', {'id': 'current', 'status': 'in_progress', 'workflow': workflow})
        self.write(f'.trellis/.runtime/sessions/{context}.json', {'current_task': '.trellis/tasks/current'})

    def test_stops_reading_at_next_real_section(self):
        class GuardedStream:
            def __enter__(self): return self
            def __exit__(self, *args): return False
            def __iter__(self):
                yield from ('# 真实标题\n', '标题导语\n', '## 第一节\n', '章节内容\n',
                            '### 第一节子目\n', '子目内容\n', '## 不得补读的下一节\n')
                raise AssertionError('读取已越过第二个二级标题')

        class GuardedPath:
            def open(self, **kwargs): return GuardedStream()

        actual = tool.summary(GuardedPath())
        self.assertEqual(actual, {'title': '真实标题', 'intro': '标题导语',
                                 'first_section': '第一节', 'content': '章节内容\n### 第一节子目\n子目内容'})

    def test_frontmatter_comments_and_fences_do_not_supply_headings(self):
        path = self.write('pseudo.md', '\ufeff---\n# frontmatter伪标题\n## frontmatter伪章节\n---\n'
                          '<!--\n# 注释伪标题\n## 注释伪章节\n-->\n'
                          '```md\n# 围栏伪标题\n## 围栏伪章节\n```\n'
                          '# 真实标题\n导语<!--隐藏文字-->。\n'
                          '~~~md\n## 导语中的围栏伪章节\n~~~\n'
                          '<!-- ## 行内注释伪章节 -->\n## 真实适用场景\n真实内容\n'
                          '```md\n## 章节中的围栏伪标题\n```\n## 下一节\n不得读取\n')
        actual = tool.summary(path)
        self.assertEqual(actual['title'], '真实标题')
        self.assertEqual(actual['first_section'], '真实适用场景')
        self.assertIn('导语。', actual['intro'])
        self.assertIn('## 章节中的围栏伪标题', actual['content'])
        self.assertNotIn('隐藏文字', actual['intro'])
        self.assertNotIn('不得读取', actual['content'])

    def test_unclosed_html_literal_inside_fence_does_not_hide_real_heading(self):
        path = self.write('literal.md', '# 真实流程\n```html\n<!-- 未闭合的代码文字\n```\n'
                          '## 真实场景\n适用范围\n## 后续\n不得读取\n')
        actual = tool.summary(path)
        self.assertEqual(actual['first_section'], '真实场景')
        self.assertEqual(actual['content'], '适用范围')
        self.assertIn('<!-- 未闭合的代码文字', actual['intro'])

    def test_new_variants_appear_without_a_static_route_table(self):
        before = self.discover()
        self.assertNotIn('fast-review', [item['selectable_id'] for item in before['candidates']])
        self.write('.trellis/workflows/fast-review.md', '# 新增流程\n## 适用场景\n动态出现。\n## 后续\n保密后续\n')
        after = self.discover()
        item = next(item for item in after['candidates'] if item['selectable_id'] == 'fast-review')
        self.assertEqual(item['content'], '动态出现。')
        self.assertFalse(item['effective'])
        self.assertEqual(after['effective'], before['effective'])

    def test_personal_team_and_task_resolution_match_native(self):
        stages = [('global', '.trellis/workflow.md'), ('team', '.trellis/workflows/team.md'),
                  ('personal', '.trellis/workflows/personal.md'), ('task', '.trellis/workflows/pinned.md')]
        for stage, expected in stages:
            with self.subTest(stage=stage):
                if stage == 'team': self.write('.trellis/config.yaml', 'default_workflow: team\n')
                if stage == 'personal': self.write('.trellis/.developer', 'name=summary-fixture\nworkflow=personal\n')
                if stage == 'task': self.activate()
                actual, native = self.discover(), self.native()
                self.assertEqual(actual['effective'], expected)
                self.assertEqual(actual['effective'], native['effective'])
                self.assertEqual(actual['default'], native['default'])
                self.assertEqual(sum(item['effective'] for item in actual['candidates']), 1)

    def test_invalid_and_missing_task_pin_warn_and_fall_back(self):
        self.write('.trellis/.developer', 'name=summary-fixture\nworkflow=personal\n')
        for pin in ('missing-workflow', '../outside'):
            with self.subTest(pin=pin):
                self.activate(pin)
                actual, native = self.discover(), self.native()
                self.assertEqual(actual['effective'], '.trellis/workflows/personal.md')
                self.assertEqual(actual['effective'], native['effective'])
                self.assertTrue(any('Warning:' in line and ('missing' in line or 'invalid' in line)
                                    for line in actual['diagnostics']))
                self.assertEqual(json.loads((self.root/'.trellis/tasks/current/task.json').read_text(encoding='utf-8'))['workflow'], pin)

    def test_no_context_does_not_borrow_another_session(self):
        self.write('.trellis/config.yaml', 'default_workflow: team\n')
        self.activate(context='another_session')
        actual, native = self.discover(context=None), self.native(context=None)
        self.assertEqual(actual['effective'], '.trellis/workflows/team.md')
        self.assertEqual(actual['effective'], native['effective'])
        self.assertFalse(next(item for item in actual['candidates'] if item['selectable_id'] == 'pinned')['effective'])

    def test_missing_summary_sections_are_explicit_diagnostics(self):
        self.write('.trellis/workflows/incomplete.md', '# 只有标题\n没有二级章节。\n')
        actual = self.discover()
        self.assertTrue(any('incomplete.md' in line and '需有限补读' in line for line in actual['diagnostics']))
        item = next(item for item in actual['candidates'] if item['selectable_id'] == 'incomplete')
        self.assertIsNone(item['first_section'])
        self.assertTrue(item['available'])


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--report-dir', type=Path)
    args = parser.parse_args()
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(WorkflowSummary)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    summary = {'tests': result.testsRun, 'failures': len(result.failures), 'errors': len(result.errors),
               'skipped': len(result.skipped), 'processes': len(PROCESSES),
               'all_fixtures_unchanged_during_reads': all(p['fixture_unchanged'] for p in PROCESSES)}
    if args.report_dir:
        args.report_dir.mkdir(parents=True, exist_ok=True)
        (args.report_dir/'summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding='utf-8')
        (args.report_dir/'processes.jsonl').write_text('\n'.join(json.dumps(p, ensure_ascii=False) for p in PROCESSES)+'\n', encoding='utf-8')
    print(json.dumps(summary, ensure_ascii=False))
    return 0 if result.wasSuccessful() else 1


if __name__ == '__main__':
    raise SystemExit(main())
