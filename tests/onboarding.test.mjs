import {directoryLinkFixture,fileLinkFixture} from './helpers/link-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {onboardingPlan,onboardingCLI} from '../core/onboarding/plan.mjs';
import {install} from '../src/install.mjs';
import {detectProfiles} from '../core/profiles/detect.mjs';
const cli=fileURLToPath(new URL('../bin/ai-agents.mjs',import.meta.url));
function fixture(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'aid-onboard-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return {root,write(rel,data=''){const p=path.join(root,rel);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,data);}};}
const hash=b=>createHash('sha256').update(b).digest('hex');
for(const variant of ['opencode','claude','cursor','codex'])test(`${variant}: onboarding CLI is read-only and previews exact installer output`,t=>{
  const f=fixture(t);f.write('package.json',JSON.stringify({dependencies:{next:'1'},scripts:{test:'never-execute-test-command'}}));f.write('package-lock.json','{}');
  if(variant==='codex')f.write('AGENTS.md','# Existing project instructions\n');
  const before=fs.readdirSync(f.root).sort();const run=spawnSync(process.execPath,[cli,'onboard','plan','--variant',variant],{cwd:f.root,encoding:'utf8',timeout:10000});
  assert.equal(run.status,0,run.stderr);const p=JSON.parse(run.stdout);
  assert.equal(p.variant,variant);assert.equal(p.state,'review-required');assert.equal(p.executionAuthorized,false);assert.equal(p.liveValidated,false);assert.equal(p.installation.installed,14);assert.equal(p.installation.installedSkills,28);assert.equal(p.modules[0].profiles[0].id,'nextjs');assert.deepEqual(fs.readdirSync(f.root).sort(),before);assert.ok(!run.stdout.includes('never-execute-test-command'));
  assert.equal(onboardingPlan(f.root,{variant}).proposalDigest,p.proposalDigest);
  // Separate fixture-only installation to compare preview hashes with real local installer writes.
  install(f.root,false,variant);
  for(const c of p.installation.changes){assert.equal(c.operation,'create');assert.equal(hash(fs.readFileSync(path.join(f.root,c.path))),c.afterSha256);}
  const up=onboardingPlan(f.root);assert.equal(up.operation,'update');assert.equal(up.variant,variant);assert.equal(up.state,'review-required');assert.ok(up.installation.changes.every(c=>c.operation==='unchanged'));
});
test('explicit Laravel and Nuxt modules retain separate check cwd and database requirements',t=>{
  const f=fixture(t);f.write('api/composer.json','{"require":{"laravel/framework":"*"}}');f.write('api/artisan');f.write('web/package.json','{"dependencies":{"nuxt":"*"},"scripts":{"build":"nuxt build"}}');f.write('web/pnpm-lock.yaml');f.write('.env','PRIVATE_DATABASE_VALUE');
  const p=onboardingPlan(f.root,{modules:['api','web']});assert.deepEqual(p.modules.map(x=>x.path),['.','api','web']);assert.equal(p.modules[1].profiles[0].id,'laravel');assert.equal(p.modules[2].profiles[0].id,'nuxt');assert.ok(p.modules[1].checks.every(c=>c.cwd==='api'&&c.warnings.some(w=>w.includes('disposable database'))));assert.ok(p.modules[2].checks.every(c=>c.cwd==='web'&&c.argv[0]==='pnpm'));assert.ok(!JSON.stringify(p).includes('PRIVATE_DATABASE_VALUE'));assert.equal(fs.existsSync(path.join(f.root,'.ai-agents')),false);
});
test('Codex onboarding preserves AGENTS.md and explicit pnpm resolves dual lockfiles read-only',t=>{
  const f=fixture(t),agents='# Existing project policy\n';
  f.write('AGENTS.md',agents);
  f.write('frontend/package.json',JSON.stringify({dependencies:{nuxt:'1'},scripts:{test:'nuxt test',build:'nuxt build'}}));
  f.write('frontend/package-lock.json','npm-lock');
  f.write('frontend/pnpm-lock.yaml','pnpm-lock');
  const p=onboardingCLI(f.root,['plan','--variant','codex','--module','frontend','--package-manager','pnpm']);
  const frontend=p.modules.find(m=>m.path==='frontend');
  assert.equal(p.state,'review-required');assert.deepEqual(p.blockers,[]);
  assert.equal(p.packageManager,'pnpm');
  assert.deepEqual(frontend.packageManagers,['npm','pnpm']);assert.equal(frontend.selectedPackageManager,'pnpm');
  assert.deepEqual(frontend.checks.map(c=>c.argv),[['pnpm','test'],['pnpm','run','build']]);
  assert.ok(frontend.checks.every(c=>c.warnings.some(w=>w.includes('Multiple lockfiles remain'))));
  assert.ok(p.existingRules.includes('AGENTS.md'));
  assert.ok(!p.installation.changes.some(c=>c.path==='AGENTS.md'));
  assert.equal(fs.readFileSync(path.join(f.root,'AGENTS.md'),'utf8'),agents);
  assert.equal(fs.readFileSync(path.join(f.root,'frontend/package-lock.json'),'utf8'),'npm-lock');
  assert.equal(fs.readFileSync(path.join(f.root,'frontend/pnpm-lock.yaml'),'utf8'),'pnpm-lock');
  assert.equal(fs.existsSync(path.join(f.root,'.ai-agents')),false);
  assert.throws(()=>onboardingCLI(f.root,['plan','--package-manager','unknown']),/Unknown package manager/);
});
test('existing rulebook and modified managed files block onboarding without overwriting',t=>{
  const f=fixture(t);f.write('AGENTS.md','keep existing rules');let p=onboardingPlan(f.root);assert.equal(p.state,'blocked');assert.match(p.blockers.join(' '),/preserved/);assert.equal(fs.readFileSync(path.join(f.root,'AGENTS.md'),'utf8'),'keep existing rules');assert.equal(fs.existsSync(path.join(f.root,'.ai-agents')),false);
  fs.unlinkSync(path.join(f.root,'AGENTS.md'));install(f.root);f.write('.opencode/agents/aid-backend.md','keep customization');p=onboardingPlan(f.root);assert.equal(p.state,'blocked');assert.equal(fs.readFileSync(path.join(f.root,'.opencode/agents/aid-backend.md'),'utf8'),'keep customization');
});
test('module traversal, duplicates, symlinks, nested repos and protected paths are rejected',t=>{
  const f=fixture(t);fs.mkdirSync(path.join(f.root,'nested'));f.write('nested/.git','gitdir: somewhere');fs.mkdirSync(path.join(f.root,'.codex'));fs.mkdirSync(path.join(f.root,'.agents'));directoryLinkFixture(f.root,path.join(f.root,'linked'));
  for(const modules of [['../other'],['/tmp'],['.ai-agents'],['.codex'],['.agents'],['linked'],['nested'],['a','a']])assert.throws(()=>onboardingPlan(f.root,{modules}));
  assert.throws(()=>onboardingCLI(f.root,['plan','--variant','claude','--variant','cursor']));assert.throws(()=>onboardingCLI(f.root,['apply']));
});
test('unsafe framework marker and conflicting lockfiles block preparation; generic Composer is not Laravel',t=>{
  const f=fixture(t);f.write('composer.json','{"require":{"other/library":"*"}}');assert.deepEqual(detectProfiles(f.root),[]);f.write('package-lock.json');f.write('yarn.lock');fileLinkFixture(path.join(f.root,'composer.json'),path.join(f.root,'package.json'));
  const p=onboardingPlan(f.root);assert.equal(p.state,'blocked');assert.match(p.blockers.join(' '),/Unsafe.*package.json/);assert.match(p.blockers.join(' '),/Conflicting.*lockfiles/);assert.equal(p.modules[0].profiles.length,0);
});
test('installed variant cannot be silently switched and unsafe policy blocks preflight',t=>{
  const f=fixture(t);install(f.root,false,'claude');assert.equal(onboardingPlan(f.root,{variant:'cursor'}).state,'blocked');
  const config=JSON.parse(fs.readFileSync(path.join(f.root,'.ai-agents/project.json'),'utf8'));config.githubShipping=true;f.write('.ai-agents/project.json',JSON.stringify(config));assert.equal(onboardingPlan(f.root).state,'blocked');
});

test('automatic nested module onboarding is read-only with module-specific checks',t=>{
  const f=fixture(t),agents='# Existing project instructions\r\n';
  f.write('AGENTS.md',agents);
  f.write('backend-laravel/composer.json','{"require":{"laravel/framework":"*"}}');f.write('backend-laravel/artisan');
  f.write('apps/frontend/package.json','{"dependencies":{"nuxt":"*"},"scripts":{"build":"nuxt build"}}');
  f.write('apps/frontend/pnpm-lock.yaml','lockfile');
  f.write('node_modules/fake/package.json','{"dependencies":{"nuxt":"*"}}');
  const p=onboardingPlan(f.root,{variant:'codex'});
  assert.equal(p.state,'review-required');assert.equal(p.executionAuthorized,false);assert.deepEqual(p.blockers,[]);
  assert.deepEqual(p.modules.map(m=>m.path),['.','backend-laravel','apps/frontend']);
  assert.equal(p.modules[1].profiles[0].id,'laravel');assert.equal(p.modules[2].profiles[0].id,'nuxt');
  assert.ok(p.modules[1].checks.every(c=>c.cwd==='backend-laravel'&&c.warnings.some(w=>w.includes('disposable database'))));
  assert.ok(p.modules[2].checks.every(c=>c.cwd==='apps/frontend'&&c.argv[0]==='pnpm'));
  assert.equal(fs.readFileSync(path.join(f.root,'AGENTS.md'),'utf8'),agents);
  assert.equal(fs.readFileSync(path.join(f.root,'apps/frontend/pnpm-lock.yaml'),'utf8'),'lockfile');
  assert.equal(fs.existsSync(path.join(f.root,'.ai-agents')),false);
  assert.deepEqual(onboardingPlan(f.root,{variant:'codex',modules:['apps/frontend']}).modules.map(m=>m.path),['.','apps/frontend']);
});

test('hard-linked framework marker is rejected independently of symlink privileges',t=>{
  const f=fixture(t);f.write('original.json','{"dependencies":{"nuxt":"*"}}');
  fs.linkSync(path.join(f.root,'original.json'),path.join(f.root,'package.json'));
  const p=onboardingPlan(f.root);assert.equal(p.state,'blocked');assert.match(p.blockers.join(' '),/Unsafe.*package.json/);
  assert.equal(p.modules[0].profiles.length,0);assert.equal(fs.existsSync(path.join(f.root,'.ai-agents')),false);
});
