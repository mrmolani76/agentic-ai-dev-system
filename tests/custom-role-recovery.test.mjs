import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {propose,validatePlan} from '../core/execution/plan.mjs';
import {rolePolicy,checkPlanRoles} from '../core/roles/registry.mjs';
import {WorkflowEngine} from '../core/workflow/engine.mjs';
const manifest={id:'a11y-audit',baseRole:'ui-ux',guidance:'Inspect keyboard navigation.'};
const config={customAgents:[manifest]};
const request={instruction:'Review screens',roles:[],customAgents:[manifest.id]};
test('custom specialization remains read-only and has a bound digest',()=>{
 const p=validatePlan(propose(request,config)),t=p.tasks.find(x=>x.customAgent);
 assert.equal(t.role,'ui-ux');assert.equal(t.writer,false);assert.deepEqual(t.allowedPaths,[]);
 assert.equal(t.customAgent.id,manifest.id);assert.match(t.customAgent.digest,/^[a-f0-9]{64}$/);
 assert.ok(p.tasks.filter(t=>['tester','reviewer','security'].includes(t.role)).every(g=>g.deps.includes(t.id)));
 assert.throws(()=>checkPlanRoles({customAgents:[{...manifest,guidance:'Changed'}]},p),/changed/);
 assert.throws(()=>checkPlanRoles({},p),/changed/);
});
test('custom manifests and allowlist cannot expand authority',()=>{
 assert.throws(()=>rolePolicy({customAgents:[{...manifest,baseRole:'backend'}]}),/Invalid custom/);
 assert.throws(()=>rolePolicy({customAgents:[{...manifest,writer:true}]}),/Invalid custom/);
 assert.throws(()=>rolePolicy({delegationAllowlist:['analyst']}),/Mandatory/);
 const allow=['analyst','architect','tester','reviewer','security'];
 assert.throws(()=>propose(request,{...config,delegationAllowlist:allow}),/not delegated/);
 assert.throws(()=>propose({instruction:'Change API',roles:['backend'],scopes:{backend:['app.js']}},{delegationAllowlist:allow}),/not allowed/);
});
test('cancel requires idle state; terminal cancellation persists across connections',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'aid-cancel-'));
 const e=new WorkflowEngine(root);t.after(()=>{e.close();fs.rmSync(root,{recursive:true,force:true});});
 const p=propose({instruction:'Review',roles:[]}),work=e.create(p.instruction,p.tasks);
 const [claim]=e.claim(work);assert.throws(()=>e.cancel(work,'superseded',true),/Active or uncertain/);
 e.finish(work,claim.id,claim.token,'passed','observed');
 assert.throws(()=>e.cancel(work,'superseded',false),/confirmation/);
 assert.equal(e.cancel(work,'superseded',true).state,'cancelled');
 assert.equal(e.cancel(work,'second reason',true).cancellation.reason,'superseded');
 assert.deepEqual(e.claim(work),[]);assert.match(e.report(work),/Status: cancelled/);
 const other=new WorkflowEngine(root);try{assert.equal(other.status(work).state,'cancelled');assert.deepEqual(other.claim(work),[]);}finally{other.close();}
});
