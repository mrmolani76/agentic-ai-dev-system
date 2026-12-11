import fs from 'node:fs';
import {WorkflowEngine} from '../workflow/engine.mjs';
import {executionCLI} from '../execution/cli.mjs';
import {ExecutionRunner} from '../execution/runner.mjs';
import {WorkTracker} from '../tracking/tracker.mjs';
import {CommandFailureRepair} from '../repair/command-failure.mjs';
import {CheckRegistry} from '../verification/registry.mjs';
import {VerificationReport} from '../verification/report.mjs';
import {profileProposal,registerProfileChecks} from '../profiles/integration.mjs';
import {NotificationOutbox} from '../notifications/outbox.mjs';
import {assertDevelopmentPolicy} from '../../src/rulebook.mjs';

function status(engine,work){
  const scheduler=engine.status(work),verification=new VerificationReport(engine).report(work);
  const approvals=engine.db.prepare('SELECT id,operation,status,expires_at FROM approval_requests WHERE work=? ORDER BY created_at').all(work);
  const deliveries=engine.db.prepare('SELECT id,status,expected_head,branch FROM delivery_intents WHERE work=? ORDER BY created_at').all(work);
  const repairs=engine.db.prepare('SELECT id,state,attempts FROM repair_cycles WHERE work=? ORDER BY created_at').all(work);
  const notifications=engine.db.prepare('SELECT id,event_type,state FROM notification_outbox WHERE work=? ORDER BY created_at').all(work);
  const guard=engine.db.prepare('SELECT kind,work,id FROM controller_guard').get()??null;
  const interrupted=engine.db.prepare("SELECT 1 FROM parallel_batches WHERE work=? AND state IN ('preparing','running','integrating','recovery-required') LIMIT 1").get(work)||repairs.some(r=>r.state==='running');
  const state=scheduler.state==='cancelled'?'cancelled':guard||interrupted?'recovery-required':verification.gates.verified?'verified-local':scheduler.state==='verified'||repairs.some(r=>r.state==='role-gates-passed')?'verification-pending':scheduler.state;
  return {work,state,scheduler,verification,approvals,deliveries,repairs,notifications,guard,technology:profileProposal(engine.root,work),note:'Local verification and remote shipping are separate; this command never commits, pushes or sends mail.'};
}
function queue(engine,config,work,state){
  if(config.workflowNotifications!==true)return [];
  const event=state==='verified-local'?'work-completed':state==='blocked'||state==='recovery-required'||state==='cancelled'?'work-blocked':state==='verification-pending'?'verification-pending':null;
  return event?new NotificationOutbox(engine).enqueueEvent(work,event,state):[];
}
export async function pipelineCLI(root,variant,config,args){
  assertDevelopmentPolicy(config);const [cmd,...rest]=args;
  if(cmd==='plan'&&rest.length===1)return executionCLI(root,variant,config,['plan',...rest]);
  if(cmd==='create'&&rest.length===1)return executionCLI(root,variant,config,['create',...rest]);
  if(cmd==='profile-review'&&rest.length===2){const engine=new WorkflowEngine(root);try{return registerProfileChecks(engine,rest[0],JSON.parse(fs.readFileSync(rest[1],'utf8')));}finally{engine.close();}}
  if(cmd==='run'&&rest.length>=2&&rest[1]==='--confirm-isolated'){
    // A run always includes independent verification. No automatic shipping.
    if(rest.includes('--verify'))throw Error('Pipeline automatically requests independent verification');
    const preflight=new WorkflowEngine(root);try{preflight.status(rest[0]);if(!new CheckRegistry(preflight).list(rest[0]).some(c=>c.required))throw Error('Register at least one reviewed required independent check before pipeline run');}finally{preflight.close();}
    const result=await executionCLI(root,variant,config,['run',...rest,'--verify','execute']);
    const engine=new WorkflowEngine(root);try{
      const summary=status(engine,rest[0]);if(['recovery-required','blocked','cancelled','waiting','limit-reached'].includes(result.state))summary.state=result.state;let queued=[];try{queued=queue(engine,config,rest[0],summary.state);}catch{return {...summary,result,notificationWarning:'Work persisted; notification queue could not be updated'};}
      return {...summary,result,queued};
    }finally{engine.close();}
  }
  if(cmd==='repair-command'&&rest.length===4&&rest[3]==='--confirmed-isolated-and-failure-reviewed'){
    const [work,scopeFile,run]=rest;
    const paths=JSON.parse(fs.readFileSync(scopeFile,'utf8'));
    const engine=new WorkflowEngine(root);
    try{
      const runner=new ExecutionRunner(engine,new WorkTracker(engine),{variant,config});
      const result=await new CommandFailureRepair(runner,{reviewedRun:run}).run(work,paths,{confirmedIsolated:true});
      const summary=status(engine,work);
      if(['recovery-required','blocked','cancelled','waiting','limit-reached','verification-pending'].includes(result.state))summary.state=result.state;
      let queued=[];
      try{queued=queue(engine,config,work,summary.state);}catch{return {...summary,result,notificationWarning:'Work persisted; notification queue could not be updated'};}
      return {...summary,result,queued};
    }finally{engine.close();}
  }
  if(cmd==='status'&&rest.length===1){const engine=new WorkflowEngine(root);try{return status(engine,rest[0]);}finally{engine.close();}}
  throw Error('pipeline plan REQUEST.json | create PLAN.json | profile-review WORK REVIEW.json | run WORK --confirm-isolated [--parallel N] [--auto-repair-scope PATHS.json] | repair-command WORK PATHS.json CHECK_RUN --confirmed-isolated-and-failure-reviewed | status WORK');
}
