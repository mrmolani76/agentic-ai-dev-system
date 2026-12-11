import fs from 'node:fs';
import {WorkflowEngine} from '../workflow/engine.mjs';
import {CheckRegistry} from './registry.mjs';
import {VerificationRunner} from './runner.mjs';
import {VerificationReport} from './report.mjs';
import {reconcileGuard} from '../security/guard.mjs';
import {assertDevelopmentPolicy} from '../../src/rulebook.mjs';

export async function verifyCLI(root, config, args) {
  assertDevelopmentPolicy(config);
  const [cmd, ...rest] = args;
  const e = new WorkflowEngine(root);
  try {
    const registry = new CheckRegistry(e);
    const runner = new VerificationRunner(e,config);
    const report = new VerificationReport(e);
    if(cmd==='guard-status'&&rest.length===0)return {guard:e.db.prepare('SELECT * FROM controller_guard').get()??null};
    if(cmd==='reconcile'&&rest.length===2&&rest[1]==='--confirmed-stopped-and-reviewed')return reconcileGuard(e,rest[0],true);
    if (cmd === 'plan' && rest.length === 1) return report.plan(rest[0]);
    if (cmd === 'register' && rest.length === 1) return registry.register(JSON.parse(fs.readFileSync(rest[0], 'utf8')));
    if (cmd === 'run' && rest.length >= 2 && rest.includes('--confirm-isolated')) {
      if(rest.slice(1).some(x=>!['--confirm-isolated','--execute','--dry-run'].includes(x)))throw Error('Unknown verification option');
      return await runner.run(rest[0],{confirmedIsolated:true,dryRun:rest.includes('--dry-run')||!rest.includes('--execute')});
    }
    if (cmd === 'report' && rest.length === 1) return report.report(rest[0]);
    throw Error('verify plan WORK | register CHECK.json | run WORK --confirm-isolated [--dry-run|--execute] | report WORK');
  } finally {
    e.close();
  }
}
