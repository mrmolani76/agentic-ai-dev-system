import fs from 'node:fs';
import {WorkflowEngine} from '../workflow/engine.mjs';
import {WorkTracker} from '../tracking/tracker.mjs';
import {ExecutionRunner} from './runner.mjs';
import {propose} from './plan.mjs';
import {profileProposal} from '../profiles/integration.mjs';
import {ParallelRuntime} from '../parallel/runtime.mjs';
import {ParallelRecovery} from '../parallel/recovery.mjs';
import {Integrator} from '../parallel/integrator.mjs';
import {VerificationRunner} from '../verification/runner.mjs';
import {AutomaticRepair} from '../repair/automatic.mjs';

export async function executionCLI(root, variant, config, args) {
  const [cmd, ...rest] = args;
  if(cmd==='plan'&&rest.length===1){const plan=propose(JSON.parse(fs.readFileSync(rest[0],'utf8')),config);return {...plan,technology:profileProposal(root)};}
  const e = new WorkflowEngine(root);
  try {
    const tracker = new WorkTracker(e);
    const runner = new ExecutionRunner(e, tracker, {variant, config});
    if (cmd === 'create' && rest.length === 1) {
      const result = runner.create(JSON.parse(fs.readFileSync(rest[0], 'utf8')));
      try { tracker.sync(); } catch {
        return {...result, projectionError: 'Work persisted; resolve tracker conflict and run work sync. Do not repeat create.'};
      }
      return result;
    }
    if (cmd === 'messages' && rest.length === 1) {
      runner.plan(rest[0]);
      return {work: rest[0], messages: runner.mailbox.history(rest[0])};
    }
    if (cmd === 'run' && rest.length >= 2 && rest[1] === '--confirm-isolated') {
      let parallel=null,repairPaths=null,verify=false;
      for(let i=2;i<rest.length;i+=2){
        if(rest[i]==='--parallel'&&parallel===null){parallel=Number(rest[i+1]);if(![1,2].includes(parallel))throw Error('Invalid --parallel value');}
        else if(rest[i]==='--verify'&&!verify&&rest[i+1]==='execute'){verify=true;}
        else if(rest[i]==='--auto-repair-scope'&&repairPaths===null&&rest[i+1]){repairPaths=JSON.parse(fs.readFileSync(rest[i+1],'utf8'));if(!Array.isArray(repairPaths))throw Error('Repair scope must be a JSON array');}
        else throw Error('Unknown or duplicate execution option');
      }
      // Preflight the isolation launcher before the original work starts if
      // auto repair is requested. No implicit unsandboxed debugger fallback.
      const automatic=repairPaths===null?null:new AutomaticRepair(runner);
      if(automatic)automatic.validateScope(rest[0],repairPaths);
      let result=await new ParallelRuntime(runner,parallel??1).run(rest[0],{confirmedIsolated:true});
      if(automatic&&result.state==='blocked'&&!result.projectionError){
        const repair=await automatic.run(rest[0],repairPaths,{confirmedIsolated:true});
        result={...result,repair,state:repair.state};
      }
      if(verify&&!result.projectionError&&['verified','verification-pending'].includes(result.state)){
        const verification=await new VerificationRunner(e,config).run(rest[0],{confirmedIsolated:true,dryRun:false});
        return {...result,verification,state:verification.state};
      }
      if(result.state==='verified')return {...result,state:'verification-pending',schedulerState:'verified'};
      return result;
    }
    if (cmd === 'workers' && rest.length === 1) {
      return new ParallelRecovery(e).status(rest[0]);
    }
    if (cmd === 'recover' && rest.length === 3 && rest[2] === '--confirmed-stopped') {
      if(e.db.prepare("SELECT 1 FROM parallel_batches WHERE work=? AND state IN ('preparing','running','integrating','recovery-required') LIMIT 1").get(rest[0])||e.db.prepare("SELECT 1 FROM worker_attempts w JOIN tasks t ON t.work=w.work AND t.id=w.task AND t.attempts=w.attempt WHERE w.work=? AND w.task=? AND t.state='running'").get(rest[0],rest[1]))throw Error('Use recover-parallel for worker claims');
      return runner.recover(rest[0], rest[1], true);
    }
    if (cmd === 'recover-parallel' && rest.length === 3 && rest[2] === '--confirmed-stopped') {
      const rec = new ParallelRecovery(e).recover(rest[0], rest[1], {confirmedStopped: true});
      const execution = runner.recover(rest[0], rest[1], true);
      return {...rec, execution};
    }
    if (cmd === 'reconcile-parallel' && rest.length === 2 && rest[1] === '--confirmed-stopped-and-reviewed') {
      return new ParallelRecovery(e).reconcile(rest[0],{confirmedStoppedAndReviewed:true});
    }
    if (cmd === 'cleanup' && rest.length >= 1) {
      const dry = !rest.includes('--execute');
      const confirmed = rest.includes('--confirmed-stopped');
      return new ParallelRecovery(e).cleanup(rest[0], {dryRun: dry, confirmedStopped: confirmed});
    }
    if (cmd === 'integration' && rest.length === 1) {
      return {work: rest[0], journal: new Integrator(e).journal(rest[0])};
    }
    throw Error('execution plan REQUEST.json | create PLAN.json | run WORK --confirm-isolated [--parallel N] [--auto-repair-scope PATHS.json] [--verify execute] | messages WORK | workers WORK | recover WORK TASK --confirmed-stopped | recover-parallel WORK TASK --confirmed-stopped | reconcile-parallel WORK --confirmed-stopped-and-reviewed | cleanup WORK [--dry-run|--execute --confirmed-stopped] | integration WORK');
  } finally {
    e.close();
  }
}
