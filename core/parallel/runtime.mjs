import {ParallelScheduler} from './scheduler.mjs';
import {Integrator} from './integrator.mjs';
import {sourceSnapshot,snapshotDigest,sameSnapshot,isolationLauncher,prepareWorkspace,launcherEnvironment} from './runtime-workspace.mjs';
import {applyBatch} from './apply.mjs';
import {settleBatchBoundary} from './stop-boundary.mjs';
import {watchForceStop} from './force-stop.mjs';
import {snapshot,compareSnapshots} from '../execution/snapshot.mjs';
import {commandFor} from '../execution/adapters.mjs';
import {parseResult} from '../execution/result.mjs';
import {prepareRuntimeContext} from '../execution/runtime-context.mjs';
import {MAX_PROMPT_BYTES} from '../communication/mailbox.mjs';
const same=(a,b)=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());

/** Controller-owned batches. Worker processes never receive controller state. */
export class ParallelRuntime {
  constructor(runner,capacity){
    this.runner=runner;this.engine=runner.engine;this.config=runner.config;
    this.launcher=isolationLauncher(this.engine.root,this.config);
    this.scheduler=new ParallelScheduler(this.engine,{...this.config,maxConcurrentAgents:Math.min(capacity,this.config.maxConcurrentAgents??capacity),maxConcurrentWriters:Math.min(capacity,this.config.maxConcurrentWriters)});
    this.journal=new Integrator(this.engine);
  }
  batchState(batch,state){this.engine.db.prepare('UPDATE parallel_batches SET state=? WHERE id=?').run(state,batch);}
  async step(work,{confirmedIsolated=false,timeoutMs=120000}={}){
    if(!confirmedIsolated)throw Error('Explicit isolated development checkout confirmation required');
    if(!Number.isSafeInteger(timeoutMs)||timeoutMs<10||timeoutMs>900000)throw Error('Invalid timeout');
    const r=this.runner,e=this.engine,plan=r.plan(work),state=e.status(work);
    if(state.tasks.length!==plan.tasks.length||state.tasks.some(t=>{const p=plan.tasks.find(x=>x.id===t.id);return !p||p.role!==t.role||p.objective!==t.objective||p.writer!==Boolean(t.writer)||!same(p.deps,JSON.parse(t.deps));}))throw Error('Persisted task definitions do not match reviewed plan');
    if(state.state==='cancelled'&&state.draining)return {work,state:'recovery-required',reason:'Cancelled work still has active or uncertain claims; inspect the owning controller'};
    if(['verified','blocked','cancelled'].includes(state.state))return {work,state:state.state};
    if(e.db.prepare("SELECT 1 FROM tasks WHERE state='running' LIMIT 1").get())return {work,state:'recovery-required',reason:'A project claim is still running'};
    if(e.db.prepare("SELECT 1 FROM parallel_batches WHERE state IN ('preparing','running','integrating','recovery-required') LIMIT 1").get())return {work,state:'recovery-required',reason:'An interrupted batch requires reconciliation'};
    if(e.db.prepare('SELECT 1 FROM path_locks LIMIT 1').get())return {work,state:'recovery-required',reason:'Outstanding path reservations require review'};
    r.tracker.sync();const base=sourceSnapshot(e.root);
    const batch=this.scheduler.proposeBatch(work,plan,{confirmedIsolated:true});
    if(!batch.tasks.length)return {work,state:'waiting'};
    const claims=e.claimParallel(work,batch.tasks.map(t=>t.id),{maxWriters:batch.maxWriters,batchId:batch.batchId});
    if(!claims.length){this.batchState(batch.batchId,'not-claimed');return {work,state:e.cancellation(work)?'cancelled':'waiting'};}
    const workers=[];
    try{
      this.batchState(batch.batchId,'preparing');
      for(const claim of claims){
        const task=plan.tasks.find(t=>t.id===claim.id);
        if(task.writer)this.scheduler.locks.acquire(work,task.id,claim.attempt,task.allowedPaths);
        const reservation=this.scheduler.workspaces.reserve(work,task.id,claim.attempt);
        const checkout=prepareWorkspace(e.root,reservation,base,this.config);
        const context=r.mailbox.prepare(work,task,claim.token,plan);
        const runtime=prepareRuntimeContext(e,this.config,r.variant,work,task,plan.instruction,context);
        const cmd=commandFor(r.variant,task,runtime.prompt,{model:runtime.model});
        if(cmd.args.some(a=>Buffer.byteLength(a,'utf8')>MAX_PROMPT_BYTES))throw Error('Adapter argument exceeds safe prompt budget');
        // The launcher resolves the client inside its isolated environment.
        workers.push({claim,task,reservation,...checkout,cmd});
      }
      if(!sameSnapshot(sourceSnapshot(e.root),base))throw Error('Source changed during batch preparation');
      this.journal.record(work,{batch:batch.batchId,kind:'launch-intent',payload:{base:snapshotDigest(base),tasks:workers.map(w=>w.task.id)}});
      this.batchState(batch.batchId,'running');
      for(const w of workers)e.db.prepare("UPDATE worker_attempts SET state='running' WHERE work=? AND task=? AND attempt=?").run(work,w.task.id,w.claim.attempt);
      // Independent native client invocations overlap in wall time. Every exit
      // must be known before any controller-side integration or publication.
      const stop=watchForceStop(e,work,batch.batchId);
      let outcomes;
      try{
        outcomes=await Promise.allSettled(workers.map(w=>Promise.resolve().then(()=>{
          stop.poll();if(stop.signal.aborted)return {kind:'uncertain'};
          return r.processRunner(this.launcher,['--workspace',w.root,'--',w.cmd.command,...w.cmd.args],{cwd:w.root,timeoutMs,env:launcherEnvironment(),abortSignal:stop.signal});
        })));
        stop.poll();
      }finally{stop.close();}
      // A killed launcher does not prove Docker/sbx/provider termination.
      // Retain claims, locks and workspaces; never consume its output or retry.
      if(stop.signal.aborted)throw Error('Force-stop requested or polling failed; sandbox termination uncertain');
      if(outcomes.some(o=>o.status!=='fulfilled'||!o.value||!['ok','exit'].includes(o.value.kind)))throw Error('Worker termination uncertain');
      let invalid=false;
      for(let i=0;i<workers.length;i++){
        const w=workers[i],o=outcomes[i].value;
        w.after=snapshot(w.root);w.diff=compareSnapshots(w.before,w.after,w.task.allowedPaths,{allowDirectoryDeletion:w.task.writer});
        try{
          if(o.kind!=='ok'||w.diff.violations.length)throw Error('Worker exit or scope violation');
          w.result=parseResult(o.stdout,work,w.task);
          if(!same(w.result.changedFiles,w.diff.changed)||(w.task.writer&&w.result.status!=='passed'))throw Error('Worker result not eligible for integration');
        }catch{invalid=true;}
      }
      if(!sameSnapshot(sourceSnapshot(e.root),base))throw Error('Controller source changed during workers');
      if(settleBatchBoundary(e,work,batch.batchId,workers))return r.project({work,state:'cancelled',batchId:batch.batchId,integratedPaths:[]});
      if(invalid){
        for(const w of workers){
          this.scheduler.workspaces.seal(work,w.task.id,w.claim.attempt,'quarantined',{reason:'batch result failed or out of scope',dir:w.reservation.dir});
          this.scheduler.locks.release(work,w.task.id,w.claim.attempt);
          r.block(work,w.task,w.claim.token,'Parallel batch blocked; no patch integrated');
        }
        this.batchState(batch.batchId,'blocked');
        return r.project({work,state:'blocked',batchId:batch.batchId});
      }
      const integration=applyBatch(e,work,batch.batchId,base,workers,this.journal);
      // Publish dependency results only after the entire batch has integrated.
      for(const w of workers){
        this.scheduler.workspaces.seal(work,w.task.id,w.claim.attempt,'integrated',{dir:w.reservation.dir,digest:integration.digest});
        this.scheduler.locks.release(work,w.task.id,w.claim.attempt);
        r.finalize(work,w.task,w.claim.token,w.result,{validResponse:true,plan,sourceDigest:integration.digest});
      }
      this.batchState(batch.batchId,'integrated');
      return r.project({work,state:e.status(work).state,batchId:batch.batchId,integratedPaths:integration.paths,removedDirectories:integration.removedDirectories});
    }catch{
      // Keep any active claims/locks and workspaces for explicit reconciliation.
      // No blind retry, automatic rollback, or cleanup of an uncertain apply.
      this.batchState(batch.batchId,'recovery-required');
      this.journal.record(work,{batch:batch.batchId,kind:'recovery-required',payload:{reason:'Batch preparation, execution or integration did not finish safely'}});
      return {work,state:'recovery-required',batchId:batch.batchId,reason:'Inspect journal and workspaces; confirm all workers stopped before recovery'};
    }
  }
  async run(work,options){
    let result;for(let i=0;i<80*(this.config.maxRetries+1);i++){
      result=await this.step(work,options);
      if(result.projectionError||result.state!=='pending')return result;
    }
    return {...result,state:'limit-reached'};
  }
}
