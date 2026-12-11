import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {WorkflowEngine} from '../core/workflow/engine.mjs';
import {databaseRecoveryCLI} from '../core/migrations/recovery.mjs';
import {installTransaction} from '../src/install-transaction.mjs';
const fixture=t=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'aid-recovery-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;};
const plan=()=>['tester','reviewer','security'].map(role=>({id:role,role,objective:'Review',deps:[],writer:false}));
test('stop request drains claimed tasks and prohibits further claims',t=>{
 const root=fixture(t),e=new WorkflowEngine(root);try{const work=e.create('review',plan()),[task]=e.claim(work,1);assert.equal(e.leases(work)[0].state,'active');assert.equal(e.cancel(work,'stop',true,{drain:true}).draining,true);assert.deepEqual(e.claim(work,1),[]);e.finish(work,task.id,task.token,'failed','review stopped');assert.equal(e.status(work).draining,false);assert.deepEqual(e.leases(work),[]);assert.equal(e.status(work).state,'cancelled');}finally{e.close();}
});
test('backup and stage preserve original database and reject tampering',t=>{
 const root=fixture(t),e=new WorkflowEngine(root);e.create('review',plan());e.close();const backup=databaseRecoveryCLI(root,['backup','--confirmed-exclusive']);const staged=databaseRecoveryCLI(root,['stage',backup.id,'--confirmed-reviewed']);assert.equal(staged.liveDatabaseChanged,false);assert.notEqual(staged.path,backup.path);fs.appendFileSync(backup.path,'tamper');assert.throws(()=>databaseRecoveryCLI(root,['stage',backup.id,'--confirmed-reviewed']),/checksum/);
});
test('installer writes complete content and clears journal on success',t=>{
 const root=fixture(t),file=path.join(root,'AGENTS.md');fs.writeFileSync(file,'before');installTransaction(root,[[file,Buffer.from('after')]]);assert.equal(fs.readFileSync(file,'utf8'),'after');assert.equal(fs.existsSync(path.join(root,'.ai-agents/install-transaction.json')),false);
});
