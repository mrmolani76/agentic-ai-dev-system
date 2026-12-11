import {AutomaticRepair} from './automatic.mjs';
import {CheckRegistry} from '../verification/registry.mjs';
import {digestJSON,gateWork,roleEvidence} from '../verification/gates.mjs';
import {VerificationRunner} from '../verification/runner.mjs';

// Explicitly reviewed, known nonzero unit/integration exits only. A failing
// command does not by itself identify a source bug. The operator selects the
// exact observed run after checking its sandbox, artifacts and diagnostics.
export class CommandFailureRepair extends AutomaticRepair {
  constructor(runner,{reviewedRun}={}){
    super(runner);
    if(typeof reviewedRun!=='string'||!reviewedRun.trim())throw Error('Reviewed check run ID required');
    this.reviewedRun=reviewedRun;
    // The inherited configured budget is persistent and shared with role repair.
    this.limit=Math.min(3,this.limit);
    this.registry=new CheckRegistry(this.engine);
  }
  assertIdle(){
    super.assertIdle();
    if(this.db.prepare('SELECT 1 FROM controller_guard').get())throw Error('Controller guard requires review');
    if(this.db.prepare("SELECT 1 FROM repair_cycles WHERE state='running' LIMIT 1").get())throw Error('Repair cycle requires review');
  }
  eligible(work,paths,{matchReviewedRun=true}={}){
    this.assertIdle();
    const state=this.engine.status(work),plan=this.runner.plan(work),digest=this.digest();
    const gate=gateWork(this.engine,work);
    if(state.state!=='verified'||this.engine.cancellation(work)||this.engine.cancellation(gate)||roleEvidence(this.engine,gate,digest).blockers.length)throw Error('Current quality gates must have passed');
    const checks=this.registry.list(work),defs=digestJSON(checks);
    const session=this.db.prepare('SELECT * FROM verification_sessions WHERE work=? ORDER BY rowid DESC LIMIT 1').get(work);
    if(!session||session.state!=='finished'||session.gate_work!==gate||session.digest!==digest||session.definitions_digest!==defs)throw Error('Current complete independent verification session required');
    if(this.db.prepare('SELECT 1 FROM check_invalidations WHERE work=? AND at>=? LIMIT 1').get(work,session.at))throw Error('Verification evidence invalidated');
    const runs=this.db.prepare('SELECT r.* FROM verification_session_runs s JOIN check_runs r ON r.id=s.run WHERE s.session=?').all(session.id);
    if(runs.length!==checks.length||new Set(runs.map(r=>r.check_id)).size!==checks.length||runs.some(r=>r.work!==work||r.snapshot_digest!==digest||!checks.some(c=>c.id===r.check_id)))throw Error('Incomplete check evidence');
    const failed=checks.filter(c=>c.required).map(c=>({check:c,run:runs.find(r=>r.check_id===c.id)})).filter(({run})=>run?.outcome!=='passed'||run.exit_code!==0);
    if(failed.length!==1||runs.some(r=>!['passed','failed'].includes(r.outcome)))throw Error('Exactly one known required failure and no uncertain runs required');
    const {check,run}=failed[0];
    if((matchReviewedRun&&run?.id!==this.reviewedRun)||!['unit','integration'].includes(check.kind)||check.expectedArtifacts.length||run.outcome!=='failed'||!Number.isInteger(run.exit_code)||run.exit_code<1||run.exit_code>124||run.truncated||run.failure_reason!=='command-exit')throw Error('Check is not eligible for controlled repair');
    if(runs.some(r=>r.id!==run.id&&(r.outcome!=='passed'||r.exit_code!==0)))throw Error('Other checks must pass');
    const approved=new Set(plan.tasks.filter(t=>t.writer).flatMap(t=>t.allowedPaths));
    if(paths.some(p=>!approved.has(p)))throw Error('Repair scope cannot exceed original approved writer paths');
    const task=state.tasks.find(t=>t.role==='tester'&&!t.writer);
    return {plan,digest,proposals:[{taskId:task.id,fingerprint:digestJSON({session:session.id,run:run.id,check:check.id,digest,defs})}],evidence:[{kind:'reviewed independent command failure',checkId:check.id,runId:run.id,exitCode:run.exit_code,command:check.argv,cwd:check.cwd,acceptanceCriteria:String(check.acceptance_criteria??'').slice(0,500),outputDigestOnly:true,note:'Diagnose safely; do not change tests, check definitions or security controls.'}],defs,checkId:check.id,runId:run.id,gate};
  }
  async run(root,paths,options={}){
    if(options.confirmedIsolated!==true)throw Error('Confirm exclusive isolated checkout');
    paths=this.validateScope(root,paths);
    if(this.db.prepare('SELECT 1 FROM repair_attempts WHERE repair_task=?').get(root)||this.history.cycles(root).length)throw Error('Start from original work with no prior repair history; interrupted chains require review');
    const initial=this.eligible(root,paths);
    if(initial.gate!==root)throw Error('Original verification session required');
    const attempts=[],seen=new Set([initial.digest]);
    let verification=null;
    const response=(state,reason,extra={})=>({work:root,state,attempts,verification,...(reason?{reason}:{}),...extra});
    for(let i=0;i<this.limit;i++){
      let a;
      try{a=this.reserve(root,root,paths);}catch(e){return response('blocked',e.message);}
      let result;
      try{
        if(this.engine.cancellation(root)||this.digest()!==a.baseDigest)throw Error('Work cancelled or source changed before launch');
        result=await this.runtime.run(a.child,{confirmedIsolated:true});
      }catch{return response('recovery-required','Inspect retained child and repair cycle before reconciliation',{activeAttempt:a});}
      if(result.projectionError||!['verified','blocked'].includes(result.state))return response('recovery-required','Child run incomplete; inspect retained state',{activeAttempt:a});
      if(result.state!=='verified'){
        this.finish(root,a,'blocked',{childWork:a.child,reason:'Repair role gate or writer failed'});
        attempts.push({...a,state:'blocked'});
        return response('blocked','Repair writer or role gate failed; no automatic retry');
      }
      const digest=this.digest();
      try{
        if(this.engine.status(a.child).tasks.some(t=>t.state!=='passed'||this.observation(a.child,t)!==digest))throw Error('Snapshot mismatch');
      }catch{return response('recovery-required','Child tasks lack common final snapshot',{activeAttempt:a});}
      this.finish(root,a,'role-gates-passed',{childWork:a.child,digest,independentChecks:'not-run'});
      attempts.push({...a,state:'role-gates-passed'});
      if(this.engine.cancellation(root))return response('cancelled','Original work cancelled');
      if(seen.has(digest))return response('blocked','Repair made no new source progress');
      seen.add(digest);
      if(digestJSON(this.registry.list(root))!==initial.defs)return response('blocked','Check definitions changed');
      try{verification=await new VerificationRunner(this.engine,this.runner.config).run(root,{confirmedIsolated:true,dryRun:false});}
      catch{return response('recovery-required','Independent verification interrupted; inspect before retry');}
      if(verification.state==='verified')return response('verified',null,{repairWork:a.child});
      if(verification.state!=='verification-pending')return response(verification.state,'Independent verification did not complete normally');
      let next;
      try{next=this.eligible(root,paths,{matchReviewedRun:false});}catch(e){return response('blocked',e.message);}
      if(next.gate!==a.child||next.digest!==digest||next.defs!==initial.defs||next.checkId!==initial.checkId||next.runId===this.reviewedRun)return response('blocked','New failure does not match the reviewed check and latest repair snapshot');
      this.reviewedRun=next.runId;
    }
    return response('blocked','Persistent repair attempt budget exhausted');
  }
}
