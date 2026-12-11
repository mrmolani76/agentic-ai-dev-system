import {WorkflowEngine} from '../workflow/engine.mjs';
import {RepairController} from './controller.mjs';
import {assertDevelopmentPolicy} from '../../src/rulebook.mjs';

export function repairCLI(root, config, args) {
  assertDevelopmentPolicy(config);
  const [cmd, ...rest] = args;
  const e = new WorkflowEngine(root);
  try {
    const controller = new RepairController(e, config);
    if (cmd === 'status' && rest.length === 1) return controller.status(rest[0]);
    if (cmd === 'propose' && rest.length === 1) return controller.propose(rest[0]);
    if (cmd === 'run' && rest.length >= 2 && rest[1] === '--confirm-isolated') {
      const cycleIdx = rest.indexOf('--cycle');
      const cycleId = cycleIdx !== -1 ? rest[cycleIdx + 1] : null;
      return controller.run(rest[0], {confirmIsolated: true, cycleId});
    }
    throw Error('repair status WORK | propose WORK | run WORK --confirm-isolated [--cycle CYCLE-ID]');
  } finally {
    e.close();
  }
}
