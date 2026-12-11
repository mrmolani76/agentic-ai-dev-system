import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export function gitPreflight(root, {branch = 'main'} = {}) {
  if (branch !== 'main') throw Error('Only main branch delivery is permitted by policy');
  const run = (args) => spawnSync('git', ['-C', root, ...args], {encoding: 'utf8', shell: false});
  const inside = run(['rev-parse', '--is-inside-work-tree']);
  if (inside.status !== 0 || inside.stdout.trim() !== 'true') throw Error('Not a git repository');
  const head = run(['rev-parse', 'HEAD']);
  if (head.status !== 0) throw Error('Cannot resolve HEAD');
  const current = run(['rev-parse', '--abbrev-ref', 'HEAD']);
  const remote = run(['remote', 'get-url', 'origin']);
  const status = run(['status', '--porcelain']);
  const aiAgents = path.join(root, '.ai-agents');
  const protectedPresent = fs.existsSync(aiAgents);
  return {
    branch,
    head: head.stdout.trim(),
    currentBranch: current.stdout.trim(),
    remote: remote.status === 0 ? remote.stdout.trim() : null,
    dirty: Boolean(status.stdout.trim()),
    porcelain: status.stdout.trim().split('\n').filter(Boolean).slice(0, 50),
    localStateDirPresent: protectedPresent,
    ok: current.stdout.trim() === 'main' && !status.stdout.trim().split('\n').some(l => l.includes('.ai-agents/workflow.sqlite')),
  };
}
