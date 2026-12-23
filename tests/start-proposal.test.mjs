import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {discoverModules} from '../core/profiles/discover.mjs';
import {startProposal} from '../core/execution/start-proposal.mjs';
import {validatePlan,propose} from '../core/execution/plan.mjs';
function fixture(t) {
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'aid-start-')));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  return {root,write(rel,body=''){const p=path.join(root,rel);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,body);}};
}
function modules(f,eol='\n') {
  f.write('backend-laravel/composer.json',JSON.stringify({require:{'laravel/framework':'*'}},null,2).replaceAll('\n',eol));
  f.write('backend-laravel/artisan');
  f.write('apps/frontend/package.json',JSON.stringify({dependencies:{nuxt:'*'}},null,2).replaceAll('\n',eol));
}
for(const [name,eol] of [['LF','\n'],['CRLF','\r\n']]) test(`nested Laravel and Nuxt manifests (${name})`,t=>{
  const f=fixture(t);modules(f,eol);const r=discoverModules(f.root);
  assert.deepEqual(r.modules.map(m=>[m.path,m.profiles[0].id]),[['backend-laravel','laravel'],['apps/frontend','nuxt']]);
  assert.equal(r.complete,true);
});
test('start output is valid analysis-only and never grants writer paths',t=>{
  const f=fixture(t);modules(f);const r=startProposal(f.root,'Fix Laravel backend API and Nuxt frontend');
  assert.equal(r.state,'review-required');assert.equal(r.executionAuthorized,false);assert.equal(r.mode,'analysis-only');
  assert.doesNotThrow(()=>validatePlan(r));assert.ok(r.tasks.every(t=>!t.writer&&t.allowedPaths.length===0));
  assert.deepEqual(r.deferredRoles.map(t=>t.role),['backend','frontend','debugger']);
  assert.match(r.tasks[0].objective,/backend-laravel: laravel/);assert.match(r.tasks[1].objective,/apps\/frontend: nuxt/);
  assert.equal(fs.existsSync(path.join(f.root,'.ai-agents')),false);
});
test('discovery ignores dependency, hidden, tracker and nested Git trees',t=>{
  const f=fixture(t);for(const d of ['node_modules/x','.agents/x','work/x','vendor/x','separate'])f.write(d+'/package.json','{"dependencies":{"nuxt":"*"}}');
  f.write('separate/.git','gitdir: elsewhere');assert.deepEqual(discoverModules(f.root).modules,[]);
});
test('directory links do not escape the project',t=>{
  const f=fixture(t),outside=fixture(t);outside.write('package.json','{"dependencies":{"nuxt":"*"}}');
  fs.symlinkSync(outside.root,path.join(f.root,'linked'),process.platform==='win32'?'junction':'dir');
  assert.deepEqual(discoverModules(f.root).modules,[]);
});
test('unknown project and policy-disabled role stay review-required',t=>{
  const f=fixture(t);const r=startProposal(f.root,'Fix frontend and design',{delegationAllowlist:['analyst','architect','tester','reviewer','security']});
  assert.deepEqual(r.technology.modules,[]);assert.equal(r.executionAuthorized,false);assert.ok(r.deferredRoles.every(x=>x.reason.includes('not allowed')));assert.doesNotThrow(()=>validatePlan(r));
});
test('existing explicitly scoped execution planner is not changed',()=>{
  const p=propose({instruction:'frontend',scopes:{frontend:['frontend/app.vue']}});
  assert.doesNotThrow(()=>validatePlan(p));assert.deepEqual(p.tasks.find(t=>t.writer).allowedPaths,['frontend/app.vue']);
});
test('unsafe manifest is not treated as a technology signal',t=>{
  const f=fixture(t);f.write('other.json','{"dependencies":{"nuxt":"*"}}');fs.linkSync(path.join(f.root,'other.json'),path.join(f.root,'package.json'));
  const r=discoverModules(f.root);assert.deepEqual(r.modules,[]);assert.equal(r.complete,false);assert.match(r.warnings.join(' '),/Unsafe/);
});
test('depth exhaustion is disclosed and not treated as complete discovery',t=>{
  const f=fixture(t);f.write('a/b/c/d/e/package.json','{"dependencies":{"nuxt":"*"}}');const r=discoverModules(f.root);assert.deepEqual(r.modules,[]);assert.equal(r.complete,false);assert.match(r.warnings.join(' '),/Depth limit/);
});
