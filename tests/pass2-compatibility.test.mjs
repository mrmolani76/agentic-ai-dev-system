import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {customSource,nativeRolePolicy,supervisorSource} from '../core/roles/native.mjs';
import {render as codex} from '../variants/codex/index.mjs';
import {render as claude} from '../variants/claude/index.mjs';
import {render as cursor} from '../variants/cursor/index.mjs';
import {selectOnboardingModules} from '../core/profiles/discover.mjs';
import {directoryLinkFixture,fileLinkFixture} from './helpers/link-fixture.mjs';
const lf='---\nname: aid-ui-ux\ndescription: Review interaction\nmode: subagent\n---\nRead only.\nDo not edit.\n';
const crlf=lf.replaceAll('\n','\r\n');
const custom=nativeRolePolicy({customAgents:[{id:'tourism-ux',baseRole:'ui-ux',guidance:'Review accessibility'}]}).profiles[0];
function fixture(t){const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'aid-pass2-')));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return {root,write(rel,data=''){const p=path.join(root,rel);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,data)}};}
test('custom source transforms LF and CRLF identically without weakening role contract',()=>{
  assert.equal(customSource(lf,custom),customSource(crlf,custom));
  assert.throws(()=>customSource(crlf.replace('mode: subagent','mode: primary'),custom),/Invalid custom base role/);
});
for(const [name,render,extension] of [['codex',codex,'toml'],['claude',claude,'md'],['cursor',cursor,'md']]){
  test(name+' renders LF and CRLF identically',()=>{
    assert.equal(render('aid-ui-ux.'+extension,lf),render('aid-ui-ux.'+extension,crlf));
    assert.equal(render('aid-custom-tourism-ux.'+extension,customSource(lf,custom),{baseRole:'ui-ux'}),render('aid-custom-tourism-ux.'+extension,customSource(crlf,custom),{baseRole:'ui-ux'}));
    assert.throws(()=>render('aid-ui-ux.'+extension,'broken'),/Invalid agent source/);
  });
}
test('supervisor permission normalization keeps exact deny and allow contract',()=>{
  const policy=nativeRolePolicy({});
  const deny='  - action: "subagent"\n    resource: "*"\n    effect: "deny"\n';
  const source=deny+policy.names.map(name=>`  - action: "subagent"\n    resource: "${name}"\n    effect: "allow"\n`).join('');
  assert.equal(supervisorSource(source,policy),supervisorSource(source.replaceAll('\n','\r\n'),policy));
  assert.throws(()=>supervisorSource(source.replace(deny,''),policy),/Unexpected supervisor permission contract/);
});
for(const eol of ['\n','\r\n'])test('automatic module selection is read-only ('+(eol.length===1?'LF':'CRLF')+')',t=>{
  const f=fixture(t);f.write('backend-laravel/composer.json',JSON.stringify({require:{'laravel/framework':'*'}},null,2).replaceAll('\n',eol));f.write('backend-laravel/artisan');
  f.write('apps/frontend/package.json',JSON.stringify({dependencies:{nuxt:'*'}},null,2).replaceAll('\n',eol));f.write('node_modules/fake/package.json','{"dependencies":{"nuxt":"*"}}');
  const before=fs.readdirSync(f.root).sort();
  assert.deepEqual(selectOnboardingModules(f.root,[]),{paths:['.','backend-laravel','apps/frontend'],warnings:[],mode:'automatic'});
  assert.deepEqual(selectOnboardingModules(f.root,['apps/frontend']),{paths:['.','apps/frontend'],warnings:[],mode:'explicit'});
  assert.deepEqual(fs.readdirSync(f.root).sort(),before);assert.throws(()=>selectOnboardingModules(f.root,['.']));
});
test('directory link fixture remains a link and discovery refuses it',t=>{
  const f=fixture(t),external=fixture(t);external.write('package.json','{"dependencies":{"nuxt":"*"}}');
  directoryLinkFixture(external.root,path.join(f.root,'outside'));
  assert.ok(fs.lstatSync(path.join(f.root,'outside')).isSymbolicLink());
  assert.deepEqual(selectOnboardingModules(f.root,[]).paths,['.']);
});
test('file symlink fixture is real, and discovery reports unsafe manifest',t=>{
  const f=fixture(t);f.write('target.json','{"dependencies":{"nuxt":"*"}}');
  fileLinkFixture(path.join(f.root,'target.json'),path.join(f.root,'package.json'));
  const selection=selectOnboardingModules(f.root,[]);assert.deepEqual(selection.paths,['.']);assert.match(selection.warnings.join(' '),/Unsafe/);
});
