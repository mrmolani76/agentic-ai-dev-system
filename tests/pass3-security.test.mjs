import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {validPath,propose,validatePlan} from '../core/execution/plan.mjs';
import {nativeRolePolicy} from '../core/roles/native.mjs';
import {assertRuntimeStateLocal} from '../src/runtime-git.mjs';
import {installTransaction,recoverInstall} from '../src/install-transaction.mjs';
import {install,readState,status} from '../src/install.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const rel='.ai-agents/install-transaction.json';
function fixture(t){
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'aid-pass3-')));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  return {root,p:rel=>path.join(root,rel),write(rel,data,mode=0o644){const p=path.join(root,rel);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,data);fs.chmodSync(p,mode);}};
}
function git(f,args){const r=spawnSync('git',['-C',f.root,...args],{encoding:'utf8',timeout:10000,env:Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^GIT_/i.test(key)))});assert.equal(r.status,0,r.stderr);return r.stdout;}
function entry(rel,before,after,mode=0o644){return {rel,before:before===null?null:Buffer.from(before).toString('base64'),beforeHash:before===null?null:hash(before),after:hash(after),mode};}
function journal(f,entries){f.write(rel,JSON.stringify({version:2,entries}),0o600);}
function installState(f,files){const config={mode:'development',production:false,githubShipping:false,maxConcurrentWriters:1,maxRetries:3};f.write('.ai-agents/project.json',JSON.stringify(config));f.write('.ai-agents/manifest.json',JSON.stringify({version:'0.4.0',variant:'codex',files,rolePolicyDigest:nativeRolePolicy(config).digest}));f.write('AGENTS.md','Existing instructions');}

test('writer scopes refuse Codex and skill paths, Windows aliases and wildcard names',()=>{
  for(const p of ['.codex/agents/x.toml','frontend/.AGENTS/skills/x/SKILL.md','frontend/.codex./x','frontend/.agents /x','src/CON.txt','src/LPT1','src/a?b','src/a*b','src/a:stream','src/a.','src/a ','../x']){
    assert.equal(validPath(p),false,p);assert.throws(()=>validatePlan(propose({instruction:'frontend',scopes:{frontend:[p]}})),/Invalid execution task/,p);
  }
  for(const p of ['frontend/pages/[id].vue','backend-laravel/app/Models/Hotel.php','frontend/pages/hello world.vue'])assert.equal(validPath(p),true,p);
});
test('non-Git fixture is supported without creating runtime state',t=>{
  const f=fixture(t);assert.deepEqual(assertRuntimeStateLocal(f.root),{state:'not-a-git-checkout'});assert.equal(fs.existsSync(f.p('.ai-agents')),false);
});
test('Git preflight refuses unignored runtime state before installer writes',t=>{
  const f=fixture(t);git(f,['init','-q']);f.write('.gitignore','node_modules/\r\n');const original=fs.readFileSync(f.p('.gitignore'));
  // Override any global excludes for a deterministic fixture.
  git(f,['config','core.excludesFile',f.p('empty-excludes')]);f.write('empty-excludes','');
  for(const preview of [true,false])assert.throws(()=>install(f.root,false,'codex',{preview}),/not Git-ignored/);
  assert.deepEqual(fs.readFileSync(f.p('.gitignore')),original);assert.equal(fs.existsSync(f.p('.ai-agents')),false);
});
test('Git preflight honors local exclude and preserves index, rules and config',t=>{
  const f=fixture(t);git(f,['init','-q']);f.write('.git/info/exclude','/.ai-agents/\n');f.write('.gitignore','node_modules/\r\n');f.write('AGENTS.md','Existing instructions');git(f,['add','AGENTS.md']);
  const before=['.git/info/exclude','.gitignore','AGENTS.md','.git/index','.git/config'].map(p=>fs.readFileSync(f.p(p)));
  assert.deepEqual(assertRuntimeStateLocal(f.root),{state:'ignored-and-untracked'});
  assert.deepEqual(['.git/info/exclude','.gitignore','AGENTS.md','.git/index','.git/config'].map(p=>fs.readFileSync(f.p(p))),before);
});
test('ignored but already tracked runtime state blocks preview and init',t=>{
  const f=fixture(t);git(f,['init','-q']);f.write('.gitignore','/.ai-agents/\n');f.write('.ai-agents/project.json','{}');git(f,['add','-f','.ai-agents/project.json']);const before=fs.readFileSync(f.p('.git/index'));
  for(const preview of [true,false])assert.throws(()=>install(f.root,false,'codex',{preview}),/already Git-tracked/);
  assert.deepEqual(fs.readFileSync(f.p('.git/index')),before);assert.equal(fs.readFileSync(f.p('.ai-agents/project.json'),'utf8'),'{}');
});
test('nested Git project is rejected rather than changing parent checkout state',t=>{
  const f=fixture(t);git(f,['init','-q']);fs.mkdirSync(f.p('frontend'));assert.throws(()=>assertRuntimeStateLocal(f.p('frontend')),/Git checkout root/);
});
test('managed manifest cannot designate arbitrary application or credential files',t=>{
  const f=fixture(t);installState(f,{'.env':hash('not a real secret')});assert.throws(()=>readState(f.root),/Invalid managed-file manifest/);
  installState(f,{'.ai-agents/project.json':hash('{}')});assert.throws(()=>readState(f.root),/Invalid managed-file manifest/);
});
test('status refuses hard-linked managed files without changing either link',t=>{
  const f=fixture(t),managed='.codex/agents/aid-backend.toml';f.write('original','same');fs.mkdirSync(f.p('.codex/agents'),{recursive:true});fs.linkSync(f.p('original'),f.p(managed));installState(f,{[managed]:hash('same')});
  assert.throws(()=>status(f.root),/Unsafe or oversized managed file/);assert.equal(fs.readFileSync(f.p('original'),'utf8'),'same');assert.equal(fs.lstatSync(f.p(managed)).nlink,2);
});
test('status accepts regular managed Codex files with matching manifest',t=>{
  const f=fixture(t),managed='.codex/agents/aid-backend.toml';f.write(managed,'agent');installState(f,{[managed]:hash('agent')});assert.equal(status(f.root).variant,'codex');assert.deepEqual(status(f.root).modified,[]);
});
test('rollback restores old bytes and removes only newly created managed files',t=>{
  const f=fixture(t),created='.codex/agents/aid-backend.toml';f.write('AGENTS.md','after');f.write(created,'new');f.write('frontend/app.vue','user');journal(f,[entry('AGENTS.md','before','after'),entry(created,null,'new')]);
  assert.deepEqual(recoverInstall(f.root,{confirmed:true}).restored,2);assert.equal(fs.readFileSync(f.p('AGENTS.md'),'utf8'),'before');assert.equal(fs.existsSync(f.p(created)),false);assert.equal(fs.readFileSync(f.p('frontend/app.vue'),'utf8'),'user');assert.equal(fs.existsSync(f.p(rel)),false);
});
test('malformed backup encoding or checksum blocks every rollback action',t=>{
  const f=fixture(t);f.write('AGENTS.md','after');const created='.codex/agents/aid-backend.toml';f.write(created,'new');
  for(const bad of [{...entry('AGENTS.md','before','after'),before:'YmVmb3Jl!'}, {...entry('AGENTS.md','before','after'),beforeHash:hash('wrong')}]){
    journal(f,[entry(created,null,'new'),bad]);assert.throws(()=>recoverInstall(f.root,{confirmed:true}),/backup encoding|checksum mismatch/i);assert.equal(fs.readFileSync(f.p(created),'utf8'),'new');assert.equal(fs.readFileSync(f.p('AGENTS.md'),'utf8'),'after');assert.ok(fs.existsSync(f.p(rel)));
  }
});
test('rollback preserves user edits and retains journal',t=>{
  const f=fixture(t);f.write('AGENTS.md','user edit');journal(f,[entry('AGENTS.md','before','after')]);assert.throws(()=>recoverInstall(f.root,{confirmed:true}),/User changes conflict/);assert.equal(fs.readFileSync(f.p('AGENTS.md'),'utf8'),'user edit');assert.ok(fs.existsSync(f.p(rel)));
});
test('POSIX mode-only user edit blocks rollback',{skip:process.platform==='win32'?'Windows chmod cannot attest POSIX mode semantics':false},t=>{
  const f=fixture(t);f.write('AGENTS.md','after',0o600);journal(f,[entry('AGENTS.md','before','after',0o644)]);assert.throws(()=>recoverInstall(f.root,{confirmed:true}),/User mode changes conflict/);assert.equal(fs.readFileSync(f.p('AGENTS.md'),'utf8'),'after');assert.equal(fs.statSync(f.p('AGENTS.md')).mode&0o777,0o600);assert.ok(fs.existsSync(f.p(rel)));
});
test('installer preview and real writes reject oversized payload, with no journal',t=>{
  const f=fixture(t);for(const preview of [true,false])assert.throws(()=>installTransaction(f.root,[[f.p('AGENTS.md'),Buffer.alloc(4*1024*1024+1)]],{preview}),/payload or size/);assert.equal(fs.existsSync(f.p('.ai-agents')),false);
});
test('normal transaction preview remains read-only, and installation clears journal',t=>{
  const f=fixture(t);f.write('AGENTS.md','old');const pending=[[f.p('AGENTS.md'),Buffer.from('new')]];
  assert.equal(installTransaction(f.root,pending,{preview:true})[0].operation,'update');assert.equal(fs.readFileSync(f.p('AGENTS.md'),'utf8'),'old');assert.equal(fs.existsSync(f.p('.ai-agents')),false);
  installTransaction(f.root,pending);assert.equal(fs.readFileSync(f.p('AGENTS.md'),'utf8'),'new');assert.equal(fs.existsSync(f.p(rel)),false);
});
