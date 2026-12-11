import {checkPlanRoles} from '../roles/registry.mjs';
import {randomUUID} from 'node:crypto';
import {Mailbox,MAX_PROMPT_BYTES} from '../communication/mailbox.mjs';
import {validatePlan} from './plan.mjs';
import {commandFor,findExecutable,runProcess,taskPrompt} from './adapters.mjs';
import {parseResult} from './result.mjs';
import {snapshot,compareSnapshots} from './snapshot.mjs';
import {prepareRuntimeContext} from './runtime-context.mjs';
import {snapshotDigest,sourceEntries} from '../parallel/runtime-workspace.mjs';
const same=(a,b)=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
const textSafe=s=>String(s).replace(/\b(?:gh[pousr]_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{16,}|sk-[A-Za-z0-9_-]{16,})\b/g,'[REDACTED]').replace(/\b(bearer\s+)[^\s,;]+/gi,'$1[REDACTED]').replace(/\b((?:password|secret|api[_ -]?key|access[_ -]?token|token)\s*[:=]\s*)[^\s,;]+/gi,'$1[REDACTED]');
function scrub(r){return Object.fromEntries(Object.entries(r).map(([k,v])=>[k,['workId','taskId','role','status','changedFiles'].includes(k)?v:Array.isArray(v)?v.map(textSafe):textSafe(v)]));}
export class ExecutionRunner {
  constructor(engine,tracker,{variant,config,processRunner=runProcess,resolveExecutable=findExecutable,snapshotter=snapshot}={}){
    if(!['opencode','claude','cursor'].includes(variant))throw Error('Invalid client variant');
    if(config?.mode!=='development'||config.production!==false||config.githubShipping!==false||!Number.isInteger(config.maxConcurrentWriters)||config.maxConcurrentWriters<1||config.maxConcurrentWriters>2||(config.maxConcurrentWriters>1&&config.isolationVerified!==true)||!Number.isInteger(config.maxRetries)||config.maxRetries<0||config.maxRetries>3)throw Error('Invalid development policy');
    this.engine=engine;this.tracker=tracker;this.db=engine.db;this.variant=variant;this.config=config;this.processRunner=processRunner;this.resolveExecutable=resolveExecutable;this.snapshotter=snapshotter;
    this.db.exec(`CREATE TABLE IF NOT EXISTS execution_plans(work TEXT PRIMARY KEY REFERENCES works(id), spec TEXT NOT NULL, variant TEXT NOT NULL); CREATE TABLE IF NOT EXISTS execution_results(work TEXT NOT NULL, task TEXT NOT NULL, attempt INTEGER NOT NULL, result TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY(work,task,attempt), FOREIGN KEY(work,task) REFERENCES tasks(work,id));`);
    this.mailbox=new Mailbox(engine);
  }
  create(input,onCreate){const plan=checkPlanRoles(this.config,validatePlan(input));const work=this.engine.create(plan.instruction,plan.tasks,id=>{this.db.prepare('INSERT INTO execution_plans VALUES(?,?,?)').run(id,JSON.stringify(plan),this.variant);onCreate?.(id);});return {work};}
  plan(work){const row=this.db.prepare('SELECT * FROM execution_plans WHERE work=?').get(work);if(!row)throw Error('Unknown execution work');if(row.variant!==this.variant)throw Error('Execution variant mismatch');return checkPlanRoles(this.config,validatePlan(JSON.parse(row.spec)));}
  finalize(work,task,token,r,{validResponse=false,plan=this.plan(work),sourceDigest=null}={}){
    const clean=scrub(r),evidence=JSON.stringify({summary:clean.summary,evidence:clean.evidence,findings:clean.findings,blockers:clean.blockers,changedFiles:clean.changedFiles});
    // Writers are never blindly retried after a failed run: their checkout may have changed.
    return this.engine.finish(work,task.id,token,clean.status,evidence,{maxRetries:task.writer?0:this.config.maxRetries,onFinish:(attempt,next)=>{
      const at=new Date().toISOString();this.db.prepare('INSERT INTO execution_results VALUES(?,?,?,?,?)').run(work,task.id,attempt,JSON.stringify(clean),at);
      if(validResponse){this.mailbox.recordResponse(work,task.id,attempt);if(sourceDigest)this.engine.event(work,task.id,'observed-result-snapshot',{attempt,digest:sourceDigest,status:clean.status});}
      if(clean.status==='passed')this.mailbox.publish(work,task,attempt,plan);
      const note=this.db.prepare('INSERT INTO tracker_notes VALUES(?,?,?,?,?,?,?,?)');
      note.run(randomUUID(),work,task.id,'handoffs',`Attempt ${attempt}: ${clean.status}`,JSON.stringify({role:clean.role,summary:clean.summary,evidence:clean.evidence,findings:clean.findings,blockers:clean.blockers,nextSteps:clean.nextSteps,next}),JSON.stringify(clean.changedFiles),at);
      if(clean.changedFiles.length)note.run(randomUUID(),work,task.id,'changes',`Observed scoped changes (attempt ${attempt})`,clean.summary,JSON.stringify(clean.changedFiles),at);
      if(clean.status!=='passed')note.run(randomUUID(),work,task.id,'bugs',`Execution issue (attempt ${attempt})`,clean.summary,'[]',at);
      if(['tester','reviewer','security','performance'].includes(task.role))note.run(randomUUID(),work,task.id,'testing',`Reported ${task.role}: ${clean.status}`,JSON.stringify(clean.evidence),'[]',at);
    }});
  }
  block(work,task,token,reason,findings=[]){return this.finalize(work,task,token,{workId:work,taskId:task.id,role:'aid-'+task.role,status:'blocked',summary:reason,changedFiles:[],evidence:[],findings,blockers:[reason],nextSteps:['Review isolated checkout and resolve blocker before creating new work.']});}
  async step(work,{confirmedIsolated=false,timeoutMs=120000}={}){
    if(confirmedIsolated!==true)throw Error('Explicit isolated development checkout confirmation required');
    if(!Number.isSafeInteger(timeoutMs)||timeoutMs<10||timeoutMs>900000)throw Error('Invalid timeout');
    const plan=this.plan(work),state=this.engine.status(work);
    if(state.tasks.length!==plan.tasks.length||state.tasks.some(t=>{const p=plan.tasks.find(x=>x.id===t.id);return !p||p.role!==t.role||p.objective!==t.objective||p.writer!==Boolean(t.writer)||!same(p.deps,JSON.parse(t.deps));}))throw Error('Persisted task definitions do not match reviewed plan');
    if(['verified','blocked','cancelled'].includes(state.state))return {work,state:state.state};
    if(state.tasks.some(t=>t.state==='running'))return {work,state:'recovery-required'};
    const executable=this.resolveExecutable(commandFor(this.variant,plan.tasks[0],'preflight').command);
    // Refuse collisions and unsupported checkout before claiming a task.
    this.tracker.sync();this.snapshotter(this.engine.root);
    const [claim]=this.engine.claim(work,1,{execution:true});if(!claim)return {work,state:'waiting'};
    const task=plan.tasks.find(t=>t.id===claim.id);
    if(!task||claim.role!==task.role||claim.writer!==task.writer||claim.objective!==task.objective){this.block(work,task??claim,claim.token,'Persisted plan mismatch');return {work,state:'blocked'};}
    let before,cmd;
    try {
      const context=this.mailbox.prepare(work,task,claim.token,plan);
      const runtime=prepareRuntimeContext(this.engine,this.config,this.variant,work,task,plan.instruction,context);
      cmd=commandFor(this.variant,task,runtime.prompt,{model:runtime.model});
      this.tracker.sync();
      before=this.snapshotter(this.engine.root);
    } catch {
      this.block(work,task,claim.token,'Preflight failed after claim; no agent launched');
      return this.project({work,task:task.id,state:'blocked'});
    }
    if(cmd.args.some(arg=>Buffer.byteLength(arg,'utf8')>MAX_PROMPT_BYTES)){this.block(work,task,claim.token,'Adapter argument exceeds safe prompt budget');return this.project({work,task:task.id,state:'blocked'});}
    let outcome;try{outcome=await this.processRunner(executable,cmd.args,{cwd:this.engine.root,timeoutMs});}catch{outcome={kind:'uncertain'};}
    if(outcome?.kind==='uncertain'||!outcome){return {work,task:task.id,state:'recovery-required',reason:'Worker termination uncertain; confirm all worker processes stopped and inspect checkout before recovery.'};}
    let diff,after;try{after=this.snapshotter(this.engine.root);diff=compareSnapshots(before,after,task.allowedPaths);}catch{return {work,task:task.id,state:'recovery-required',reason:'Checkout audit failed after execution; operator review required.'};}
    if(diff.violations.some(p=>p==='.ai-agents'||p.startsWith('.ai-agents/')))return {work,task:task.id,state:'recovery-required',reason:'Authoritative state changed during execution; do not trust or resume without operator review.'};
    let result;
    if(diff.violations.length) {this.block(work,task,claim.token,'Out-of-scope filesystem changes detected; inspect checkout.',diff.violations.slice(0,100).map(p=>'Unauthorized path: '+p));}
    else if(outcome.kind!=='ok'){this.block(work,task,claim.token,'Client exited unsuccessfully; inspect checkout.');}
    else {try{result=parseResult(outcome.stdout,work,task);if(!same(result.changedFiles,diff.changed))throw Error('Reported changes do not match observed changes');this.finalize(work,task,claim.token,result,{validResponse:true,plan,sourceDigest:snapshotDigest(sourceEntries(after))});}catch(e){this.block(work,task,claim.token,'Invalid or inconsistent agent result; inspect checkout.');}}
    return this.project({work,task:task.id,state:this.engine.status(work).state});
  }
  project(state){try{this.tracker.sync();}catch{return {...state,projectionError:'Result persisted; resolve tracker conflict and run work sync.'};}return state;}
  async run(work,options){const limit=80*(this.config.maxRetries+1);let result;for(let i=0;i<limit;i++){result=await this.step(work,options);if(result.projectionError||!result.task||!['pending','inprogress'].includes(result.state))return result;}return {...result,state:'limit-reached'};}
  recover(work,taskId,confirmedStopped){if(confirmedStopped!==true)throw Error('Confirm all worker processes stopped and checkout reviewed');const task=this.plan(work).tasks.find(t=>t.id===taskId),row=this.db.prepare('SELECT * FROM tasks WHERE work=? AND id=?').get(work,taskId);if(!task||row?.state!=='running')throw Error('No interrupted execution claim');const state=this.block(work,task,row.token,'Operator confirmed interrupted worker stopped; checkout requires fresh reviewed work.');try{this.tracker.sync();}catch{return {work,task:taskId,state,projectionError:'Recovery persisted; run work sync after resolving conflict.'};}return {work,task:taskId,state};}
}
