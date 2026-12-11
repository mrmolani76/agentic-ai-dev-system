import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {WorkflowEngine} from '../core/workflow/engine.mjs';
import {databaseRecoveryCLI} from '../core/migrations/recovery.mjs';
const confirm='--confirmed-exclusive-and-external-reviewed';
const tasks=['tester','reviewer','security'].map(role=>({id:role,role,objective:'Review fixture',deps:[],writer:false}));
function fixture(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'aid-restore-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}
function withEngine(root,fn){const e=new WorkflowEngine(root);try{return fn(e);}finally{e.close();}}
test('guarded restore archives current DB, blocks engine until review, cancels historical work', {skip:process.platform!=='linux'},t=>{
  const root=fixture(t),work=withEngine(root,e=>e.create('old fixture',tasks));
  const backup=databaseRecoveryCLI(root,['backup','--confirmed-exclusive']);
  const later=withEngine(root,e=>e.create('new fixture',tasks));
  const result=databaseRecoveryCLI(root,['restore',backup.id,confirm]);
  assert.equal(result.state,'restore-review-required');assert.ok(fs.existsSync(result.archived));
  assert.throws(()=>withEngine(root,()=>{}),/restore pending/);
  const review=databaseRecoveryCLI(root,['review-restore',result.restoreId,confirm]);
  assert.equal(review.state,'restored-reviewed');
  withEngine(root,e=>{assert.equal(e.status(work).state,'cancelled');assert.deepEqual(e.claim(work),[]);assert.throws(()=>e.status(later),/Unknown work/);});
});
test('restore refuses changed external-action ledger and keeps original', {skip:process.platform!=='linux'},t=>{
  const root=fixture(t);withEngine(root,e=>e.create('fixture',tasks));
  const backup=databaseRecoveryCLI(root,['backup','--confirmed-exclusive']);
  withEngine(root,e=>e.db.prepare('INSERT INTO notification_preferences VALUES(?,?,?,?,?)').run('fixture-pref','fixture@example.invalid','[]',0,new Date().toISOString()));
  const file=path.join(root,'.ai-agents','workflow.sqlite'),before=fs.readFileSync(file);
  assert.throws(()=>databaseRecoveryCLI(root,['restore',backup.id,confirm]),/External-action history differs/);
  assert.deepEqual(fs.readFileSync(file),before);
  assert.equal(fs.existsSync(path.join(root,'.ai-agents','database-restore-pending.json')),false);
});
test('restore refuses running claims', {skip:process.platform!=='linux'},t=>{
  const root=fixture(t),work=withEngine(root,e=>e.create('fixture',tasks));
  const backup=databaseRecoveryCLI(root,['backup','--confirmed-exclusive']);
  withEngine(root,e=>e.claim(work,1));
  assert.throws(()=>databaseRecoveryCLI(root,['restore',backup.id,confirm]),/Active or uncertain recovery state/);
});
