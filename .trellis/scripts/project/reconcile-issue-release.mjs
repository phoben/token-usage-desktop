// 按已确认的整单交付范围发现合并记录；缺少发布回执时只记录合并。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { apply: { type: 'boolean' }, issue: { type: 'string' } } });
const run = (name, args) => execFileSync(name, args, { encoding: 'utf8' }).trim();
const root = run('git', ['rev-parse', '--show-toplevel']);
process.chdir(root);
const json = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const contract = json('.github/issue-management.json');
const repo = contract.repository.full_name;
const gh = endpoint => JSON.parse(run('gh', ['api', 'repos/' + repo + '/' + endpoint]));
const runsDir = path.join(process.env.LOCALAPPDATA ?? os.tmpdir(), 'aoy-erp-local-cicd-test', 'runs');
const receipts = [];
for (const id of fs.existsSync(runsDir) ? fs.readdirSync(runsDir) : []) {
  const file = path.join(runsDir, id, 'result.json');
  if (!fs.existsSync(file)) continue;
  const r = json(file);
  if (r.run_id === id && r.status === 'SUCCEEDED' && r.remote_stage === 'COMPLETE' &&
      r.remote_state === 'CHANGED' && r.reason === 'DEPLOYED' && /^[a-f0-9]{40}$/.test(r.source_sha))
    receipts.push(r);
}
// 记录首个包含全部交付的成功发布，后续无关部署不会反复刷新评论。
receipts.sort((a,b) => a.finished_at.localeCompare(b.finished_at));
const tracked = run('git', ['-c','core.quotePath=false','ls-files','-z','--cached','--others','--exclude-standard','--','.trellis/tasks/**/release-followup.json']);
const entries = tracked.split('\0').filter(file => file && fs.existsSync(file)).map(file => {
  const dir = path.dirname(file);
  const task = json(path.join(dir,'task.json'));
  return {file, dir, task, n: Number(task.meta?.github_issue)};
}).filter(entry => !values.issue || String(entry.n) === values.issue);
const counts = new Map();
for (const {n} of entries) counts.set(n, (counts.get(n) ?? 0) + 1);
for (const {file, dir, task, n} of entries) {
  try {
    if (!Number.isSafeInteger(n) || n < 1 || task.meta.github_repo !== repo || task.meta.source_kind !== 'github_issue')
      throw Error('交付范围缺少有效来源任务');
    if (counts.get(n) !== 1) throw Error('同一 Issue 应合并登记全部必需 PR');
    const issue = gh('issues/' + n);
    if (issue.state !== 'open') continue;
    const stages = contract.labels.stage;
    if (!issue.labels.some(l => [stages.delivery, stages.review, stages.release, stages.confirmation].includes(l.name)))
      throw Error('当前阶段与发布登记不一致，请核对是否已重新进入规划或实施');
    const scope = json(file);
    if (scope.environment !== 'dev' || !scope.remaining?.trim() || !scope.requiredPrs?.length ||
        !scope.requiredPrs.every(id => Number.isSafeInteger(id) && id > 0)) throw Error('交付范围不完整');
    const prs = scope.requiredPrs.map(id => gh('pulls/' + id));
    if (!prs.every(pr => pr.merged_at)) continue;
    for (const pr of prs) {
      const lines = (pr.body ?? '').split(/\r?\n/);
      const linked = lines.some(line => /^(?:来源 Issue[：:]|关联\s|Refs\s)/i.test(line.trim()) &&
        new RegExp('(?:^|[^\\w/])#' + n + '(?!\\d)').test(line));
      if (!linked || pr.base.repo.full_name !== repo || pr.base.ref !== task.base_branch)
        throw Error('PR 来源或目标分支不匹配');
    }
    const deployed = receipts.find(r => r.environment === scope.environment && prs.every(pr =>
      spawnSync('git', ['merge-base', '--is-ancestor', pr.merge_commit_sha, r.source_sha]).status === 0));
    const stage = deployed ? 'confirmation' : 'release';
    if (!deployed && issue.labels.some(l => l.name === stages.confirmation))
      throw Error('当前机器没有目标环境成功凭证，保留待确认阶段');
    const body = ['**交付进展**', '', ...prs.map(pr =>
      `- [PR #${pr.number}](${pr.html_url}) 已合入 \`${pr.base.ref}\`。最终 HEAD 为 \`${pr.head.sha}\`，合并提交为 \`${pr.merge_commit_sha}\`。`),
      '', deployed ? `测试环境 \`${deployed.environment}\` 已发布包含上述合并的提交 \`${deployed.source_sha}\`，远端健康检查通过。发布记录 \`${deployed.run_id}\`。` : '等待目标测试环境的成功发布回执。',
      '', scope.remaining].join('\n');
    const type = Object.keys(contract.types).find(key => contract.types[key] === issue.type?.name);
    if (!type) throw Error('需先核对 Issue 类型');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'issue-release-'));
    try {
      const bodyFile = path.join(tmp,'body.md');
      fs.writeFileSync(bodyFile,body);
      const args = ['.trellis/scripts/project/issue-stage-sync.mjs','--lifecycle','--task',dir,
        '--evidence',file,'--body-file',bodyFile,'--stage',stage,'--type',type];
      if (values.apply) args.push('--apply');
      const result = JSON.parse(run(process.execPath,args));
      if (values.apply && result.pending.length) throw Error('阶段回读仍有差异');
      console.log(`#${n} ${stage}，待执行 ${result.pending.length}，已执行 ${result.applied.length}`);
    } finally { fs.rmSync(tmp,{recursive:true,force:true}); }
  } catch (error) { console.error(file, error.message); process.exitCode = 1; }
}
if (values.issue && !entries.length) { console.error('未找到该 Issue 的交付范围'); process.exitCode = 1; }
