import fs from 'node:fs';
import {WorkflowEngine} from '../workflow/engine.mjs';
import {ModelRegistry} from './registry.mjs';
import {ModelRouter} from './router.mjs';
import {ModelBudget} from './budget.mjs';
import {UsageTracker} from './usage.mjs';
import {assertDevelopmentPolicy} from '../../src/rulebook.mjs';

export function modelsCLI(root, config, args) {
  assertDevelopmentPolicy(config);
  const [cmd, ...rest] = args;
  const e = new WorkflowEngine(root);
  try {
    const registry = new ModelRegistry(e);
    const router = new ModelRouter(e);
    const budget = new ModelBudget(e);
    const usage = new UsageTracker(e);
    if (cmd === 'list') return {models: registry.list()};
    if (cmd === 'register' && rest.length === 1) return registry.upsert(JSON.parse(fs.readFileSync(rest[0], 'utf8')));
    if (cmd === 'route' && rest.length >= 2) {
      const dry = rest.includes('--dry-run');
      const work = rest[0];
      const task = rest[1];
      const roleIdx = rest.indexOf('--role');
      const role = roleIdx !== -1 ? rest[roleIdx + 1] : 'analyst';
      const decision = router.route({work, task, role});
      return dry ? {...decision, dryRun: true} : decision;
    }
    if (cmd === 'usage' && rest.length === 1) return budget.usage(rest[0]);
    if (cmd === 'record-usage' && rest.length === 1) return usage.record(JSON.parse(fs.readFileSync(rest[0], 'utf8')));
    throw Error('models list | register MODEL.json | route WORK TASK [--role ROLE] [--dry-run] | usage WORK | record-usage USAGE.json');
  } finally {
    e.close();
  }
}
