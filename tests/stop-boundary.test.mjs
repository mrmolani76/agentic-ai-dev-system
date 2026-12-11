import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {WorkflowEngine} from '../core/workflow/engine.mjs';
import {settleBatchBoundary} from '../core/parallel/stop-boundary.mjs';

function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'aid-stop-'));
  const e=new WorkflowEngine(root);t.after(()=>{e.close();fs.rmSync(root,{recursive:true,force:true});});
  const work=e.create('stop boundary fixture',[{id:'writer',role:'backend',objective:'write',deps:[],writer:true},...['tester','reviewer','security'].map(role=>({id:role,role,objective:'gate',deps:['writer'],writer:false}))]);
  const at=new Date().toISOString(),batch='batch-test',token='token-test';
  e.db.prepare("UPDATE tasks SET state='running',attempts=1,token=? WHERE work=? AND id='writer'").run(token,work);
  e.recordLease(work,'writer',token,1);
  e.db.prepare('INSERT INTO parallel_batches VALUES(?,?,?,?,?,?)').run(batch,work,at,1,'running',JSON.stringify({tasks:['writer']}));
  e.db.prepare('INSERT INTO worker_attempts VALUES(?,?,?,?,?,?,?,?,?,?)').run('worker-test',work,'writer',1,'ws-test','digest','running',at,null,'{}');
  e.db.prepare('INSERT INTO path_locks VALUES(?,?,?,?,?,?,?)').run(work,'src/main.js','writer',1,'write',at,null);
  return {e,work,batch,workers:[{task:{id:'writer'},claim:{attempt:1,token},reservation:{workspaceId:'ws-test',dir:path.join(root,'retained')}}]};
}
test('drain quarantines completed worker without result publication',t=>{
  const {e,work,batch,workers}=fixture(t);e.cancel(work,'stop',true,{drain:true});
  assert.equal(settleBatchBoundary(e,work,batch,workers),true);
  assert.equal(e.status(work).state,'cancelled');assert.equal(e.status(work).draining,false);
  assert.equal(e.db.prepare('SELECT state FROM worker_attempts').get().state,'quarantined');
  for(const table of ['path_locks','task_leases','execution_results'])assert.equal(e.db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n,0);
  assert.equal(e.db.prepare('SELECT state FROM parallel_batches').get().state,'cancelled');
});
test('integration ownership prevents a concurrent stop from being accepted',t=>{
  const {e,work,batch,workers}=fixture(t);assert.equal(settleBatchBoundary(e,work,batch,workers),false);
  assert.throws(()=>e.cancel(work,'stop',true,{drain:true}),/reconcile/);
  assert.equal(e.db.prepare('SELECT state FROM parallel_batches').get().state,'integrating');
});
test('mismatched worker identity rolls back the cancellation settlement',t=>{
  const {e,work,batch,workers}=fixture(t);e.cancel(work,'stop',true,{drain:true});workers[0].reservation.workspaceId='wrong';
  assert.throws(()=>settleBatchBoundary(e,work,batch,workers),/worker mismatch/);
  assert.equal(e.status(work).draining,true);assert.equal(e.db.prepare('SELECT count(*) AS n FROM task_leases').get().n,1);
  assert.equal(e.db.prepare('SELECT count(*) AS n FROM path_locks').get().n,1);
  assert.equal(e.db.prepare('SELECT state FROM parallel_batches').get().state,'running');
});
