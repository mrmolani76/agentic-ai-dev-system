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
    this.limit=Math.min(1,this.limit); // one new debugger work per invocation; shared persistent budget
    this.registry=new CheckRegistry(this.engine);
  }
  assertIdle(){
    super.assertIdle();
    if(this.db.prepare('SELECT 1 FROM controller_guard').get())throw Error('Controller guard requires review');
    if(this.db.prepare("SELECT 1 FROM repair_cycles WHERE state='running' LIMIT 1").get())throw Error('Repair cycle requires review');
  }
  eligible(work,paths){
    this.assertIdle();
    const state=this.engine.status(work),plan=this.runner.plan(work),digest=this.digest();
    if(state.state!=='verified'||this.engine.cancellation(work)||gateWork(this.engine,work)!==work||roleEvidence(this.engine,work,digest).blockers.length)throw Error('Current original quality gates must have passed');
    const checks=this.registry.list(work),defs=digestJSON(checks);
    const session=this.db.prepare('SELECT * FROM verification_sessions WHERE work=? ORDER BY rowid DESC LIMIT 1').get(work);
    if(!session||session.state!=='finished'||session.gate_work!==work||session.digest!==digest||session.definitions_digest!==defs)throw Error('Current complete independent verification session required');
    if(this.db.prepare('SELECT 1 FROM check_invalidations WHERE work=? AND at>=? LIMIT 1').get(work,session.at))throw Error('Verification evidence invalidated');
    const runs=this.db.prepare('SELECT r.* FROM verification_session_runs s JOIN check_runs r ON r.id=s.run WHERE s.session=?').all(session.id);
    if(runs.length!==checks.length||new Set(runs.map(r=>r.check_id)).size!==checks.length||runs.some(r=>r.work!==work||r.snapshot_digest!==digest||!checks.some(c=>c.id===r.check_id)))throw Error('Incomplete check evidence');
    const failed=checks.filter(c=>c.required).map(c=>({check:c,run:runs.find(r=>r.check_id===c.id)})).filter(({run})=>run?.outcome!=='passed'||run.exit_code!==0);
    if(failed.length!==1||runs.some(r=>!['passed','failed'].includes(r.outcome)))throw Error('Exactly one known required failure and no uncertain runs required');
    const {check,run}=failed[0];
    if(run?.id!==this.reviewedRun||!['unit','integration'].includes(check.kind)||check.expectedArtifacts.length||run.outcome!=='failed'||!Number.isInteger(run.exit_code)||run.exit_code<1||run.exit_code>124||run.truncated||run.failure_reason!=='command-exit')throw Error('Check is not eligible for controlled repair');
    if(runs.some(r=>r.id!==run.id&&(r.outcome!=='passed'||r.exit_code!==0)))throw Error('Other checks must pass');
    const approved=new Set(plan.tasks.filter(t=>t.writer).flatMap(t=>t.allowedPaths));
    if(paths.some(p=>!approved.has(p)))throw Error('Repair scope cannot exceed original approved writer paths');
    const task=state.tasks.find(t=>t.role==='tester'&&!t.writer);
    return {plan,digest,proposals:[{taskId:task.id,fingerprint:digestJSON({session:session.id,run:run.id,check:check.id,digest,defs})}],evidence:[{kind:'reviewed independent command failure',checkId:check.id,runId:run.id,exitCode:run.exit_code,command:check.argv,cwd:check.cwd,acceptanceCriteria:String(check.acceptance_criteria??'').slice(0,500),outputDigestOnly:true,note:'Diagnose safely; do not change tests, check definitions or security controls.'}],defs};
  }
  async run(root,paths,options={}){
    if(options.confirmedIsolated!==true)throw Error('Confirm exclusive isolated checkout');
    paths=this.validateScope(root,paths);
    const initial=this.eligible(root,paths);
    const result=await super.run(root,paths,options);
    if(result.state!=='verification-pending')return result;
    if(this.engine.cancellation(root)||digestJSON(this.registry.list(root))!==initial.defs)return {...result,state:'verification-pending',reason:'Check definitions changed or work cancelled; review before rerun'};
    const verification=await new VerificationRunner(this.engine,this.runner.config).run(root,{confirmedIsolated:true,dryRun:false});
    return {...result,verification,state:verification.state};
  }
}
