import fs from 'node:fs';
import {WorkflowEngine} from '../workflow/engine.mjs';
import {CheckRegistry} from './registry.mjs';
import {VerificationRunner} from './runner.mjs';
import {VerificationReport} from './report.mjs';
import {assertDevelopmentPolicy} from '../../src/rulebook.mjs';

export function verifyCLI(root, config, args) {
  assertDevelopmentPolicy(config);
  const [cmd, ...rest] = args;
  const e = new WorkflowEngine(root);
  try {
    const registry = new CheckRegistry(e);
    const runner = new VerificationRunner(e);
    const report = new VerificationReport(e);
    if (cmd === 'plan' && rest.length === 1) return report.plan(rest[0]);
    if (cmd === 'register' && rest.length === 1) return registry.register(JSON.parse(fs.readFileSync(rest[0], 'utf8')));
    if (cmd === 'run' && rest.length >= 2 && rest.includes('--confirm-isolated')) {
      const work = rest[0];
      const dry = rest.includes('--dry-run');
      const checks = registry.list(work);
      if (!checks.length) return {work, runs: [], note: 'No registered checks'};
      // Operator may run; session policy allows implementation without executing.
      return {work, runs: checks.map(c => runner.runCheck(work, c.id, {dryRun: dry || !rest.includes('--execute')}))};
    }
    if (cmd === 'report' && rest.length === 1) return report.report(rest[0]);
    throw Error('verify plan WORK | register CHECK.json | run WORK --confirm-isolated [--dry-run|--execute] | report WORK');
  } finally {
    e.close();
  }
}
