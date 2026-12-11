import fs from 'node:fs';
import {WorkTracker} from '../tracking/tracker.mjs';
import {ExecutionRunner} from '../execution/runner.mjs';
import {AutomaticRepair} from './automatic.mjs';
import {status} from '../../src/install.mjs';
import {WorkflowEngine} from '../workflow/engine.mjs';
import {RepairController} from './controller.mjs';
import {assertDevelopmentPolicy} from '../../src/rulebook.mjs';

export async function repairCLI(root, config, args) {
  assertDevelopmentPolicy(config);
  const [cmd, ...rest] = args;
  const e = new WorkflowEngine(root);
  try {
    const controller = new RepairController(e, config);
    if (cmd === 'status' && rest.length === 1) return controller.status(rest[0]);
    if (cmd === 'propose' && rest.length === 1) return controller.propose(rest[0]);
    if (cmd === 'auto' && rest.length === 4 && rest[1] === '--confirm-isolated' && rest[2] === '--scope') {
      const installed=status(root);
      if(installed.modified.length||!installed.rulebookInstalled)throw Error('Managed files or rulebook require review');
      const runner=new ExecutionRunner(e,new WorkTracker(e),{variant:installed.variant,config});
      return await new AutomaticRepair(runner).run(rest[0],JSON.parse(fs.readFileSync(rest[3],'utf8')),{confirmedIsolated:true});
    }
    if (cmd === 'reconcile' && rest.length===2 && rest[1]==='--confirmed-stopped-and-reviewed') {
      return controller.reconcile(rest[0]);
    }
    if (cmd === 'run' && rest.length >= 2 && rest[1] === '--confirm-isolated') {
      const cycleIdx = rest.indexOf('--cycle');
      const cycleId = cycleIdx !== -1 ? rest[cycleIdx + 1] : null;
      return controller.run(rest[0], {confirmIsolated: true, cycleId});
    }
    throw Error('repair status WORK | propose WORK | auto WORK --confirm-isolated --scope PATHS.json | reconcile WORK --confirmed-stopped-and-reviewed | run WORK --confirm-isolated [--cycle CYCLE-ID]');
  } finally {
    e.close();
  }
}
