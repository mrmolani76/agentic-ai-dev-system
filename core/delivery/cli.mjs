import {WorkflowEngine} from '../workflow/engine.mjs';
import {DeliveryController} from './controller.mjs';
import {assertDevelopmentPolicy} from '../../src/rulebook.mjs';

export function deliveryCLI(root, config, args) {
  assertDevelopmentPolicy(config);
  const [cmd, ...rest] = args;
  const e = new WorkflowEngine(root);
  try {
    const controller = new DeliveryController(e, config);
    if (cmd === 'prepare' && rest.length >= 1) {
      const branchIdx = rest.indexOf('--branch');
      const branch = branchIdx !== -1 ? rest[branchIdx + 1] : 'main';
      return controller.prepare(rest[0], {branch});
    }
    if (cmd === 'inspect' && rest.length === 1) return controller.inspect(rest[0]);
    if (cmd === 'status' && rest.length === 1) return controller.status(rest[0]);
    if (cmd === 'execute' && rest.length >= 3 && rest[1] === '--approval') {
      return controller.execute(rest[0], {approvalId: rest[2]});
    }
    throw Error('delivery prepare WORK [--branch main] | inspect ID | execute ID --approval APPROVAL-ID | status ID');
  } finally {
    e.close();
  }
}
