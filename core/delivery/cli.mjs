import {WorkflowEngine} from '../workflow/engine.mjs';
import {reconcileGuard} from '../security/guard.mjs';
import {DeliveryController} from './controller.mjs';
import {assertDevelopmentPolicy} from '../../src/rulebook.mjs';

export function deliveryCLI(root, config, args) {
  assertDevelopmentPolicy({...config,githubShipping:false});
  const [cmd, ...rest] = args;
  const e = new WorkflowEngine(root);
  try {
    const controller = new DeliveryController(e, config);
    if(cmd==='prepare'&&rest.length>=1){
      const opts={};for(let i=1;i<rest.length;i+=2){const flag=rest[i],value=rest[i+1];const key={'--branch':'branch','--operation':'operation','--message':'message'}[flag];if(!key||!value||Object.hasOwn(opts,key))throw Error('Invalid delivery option');opts[key]=value;}
      return controller.prepare(rest[0],opts);
    }
    if(cmd==='ci'&&rest.length===1)return controller.ci.refresh(rest[0],config);
    if(cmd==='request'&&rest.length===1)return controller.request(rest[0]);
    if(cmd==='reconcile'&&rest.length===2&&rest[1]==='--confirmed-stopped-and-reviewed')return reconcileGuard(e,rest[0],true);
    if (cmd === 'inspect' && rest.length === 1) return controller.inspect(rest[0]);
    if (cmd === 'status' && rest.length === 1) return controller.status(rest[0]);
    if (cmd === 'execute' && rest.length === 3 && rest[1] === '--approval') {
      return controller.execute(rest[0], {approvalId: rest[2]});
    }
    throw Error('delivery prepare WORK --operation local-commit --message MESSAGE | prepare WORK --operation push | request ID | inspect ID | execute ID --approval APPROVAL-ID | status ID');
  } finally {
    e.close();
  }
}
