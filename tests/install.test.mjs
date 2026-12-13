import {directoryLinkFixture} from './helpers/link-fixture.mjs';
import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {install,status,roles,projectConfig} from '../src/install.mjs';import {nativeRolePolicy,supervisorSource} from '../core/roles/native.mjs';
function project(t){const d=fs.mkdtempSync(path.join(os.tmpdir(),'aid-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d}
test('14 agents and development defaults',t=>{const d=project(t);assert.equal(roles().length,14);assert.equal(install(d).installed,14);assert.equal(projectConfig(d).production,false);assert.equal(projectConfig(d).githubShipping,false);assert.equal(status(d).modified.length,0)});
test('update preserves custom agent and project configuration',t=>{const d=project(t);install(d);const custom=path.join(d,'.opencode/agents/custom.md'),config=path.join(d,'.ai-agents/project.json');fs.writeFileSync(custom,'custom');const data=fs.readFileSync(config,'utf8');install(d,true);assert.equal(fs.readFileSync(custom,'utf8'),'custom');assert.equal(fs.readFileSync(config,'utf8'),data)});
test('update refuses modified managed agent',t=>{const d=project(t);install(d);const p=path.join(d,'.opencode/agents/aid-backend.md');fs.writeFileSync(p,'custom');assert.throws(()=>install(d,true),/preserved/);assert.equal(fs.readFileSync(p,'utf8'),'custom')});
test('init refuses a colliding preexisting agent',t=>{const d=project(t);fs.mkdirSync(path.join(d,'.opencode/agents'),{recursive:true});fs.writeFileSync(path.join(d,'.opencode/agents/aid-backend.md'),'existing');assert.throws(()=>install(d),/preserved/);assert.equal(fs.existsSync(path.join(d,'.opencode/agents/aid-analyst.md')),false)});
test('project installation isolated',t=>{const a=project(t),b=project(t);install(a);assert.equal(fs.existsSync(path.join(b,'.opencode')),false);install(b);assert.notEqual(projectConfig(a).project,projectConfig(b).project)});
test('refuse symlink or Windows junction destination',t=>{const a=project(t),b=project(t);directoryLinkFixture(b,path.join(a,'.opencode'));assert.throws(()=>install(a),/Symlink refused/);assert.equal(fs.existsSync(path.join(b,'agents')),false)});

test('folder source maps to stable installed agent names',t=>{const d=project(t);install(d);for(const name of roles()){const source=new URL('../agents/'+name.slice(4,-3)+'/agent.md',import.meta.url);const raw=fs.readFileSync(source,'utf8'),installed=fs.readFileSync(path.join(d,'.opencode/agents',name),'utf8');if(name==='aid-supervisor.md'){const policy=nativeRolePolicy(projectConfig(d));assert.equal(installed,supervisorSource(raw,policy));assert.equal((installed.match(/action: "subagent"\n    resource: "aid-[a-z-]+"\n    effect: "allow"/g)??[]).length,13);}else assert.equal(installed,raw)}});

test('supervisor permission contract accepts CRLF source',t=>{const d=project(t);install(d);const raw=fs.readFileSync(new URL('../agents/supervisor/agent.md',import.meta.url),'utf8').replace(/\r\n/g,'\n').replace(/\n/g,'\r\n'),policy=nativeRolePolicy(projectConfig(d));const rendered=supervisorSource(raw,policy);assert.equal((rendered.match(/action: "subagent"\n    resource: "aid-[a-z-]+"\n    effect: "allow"/g)??[]).length,13)});

test('installs 28 namespaced skills',t=>{const d=project(t);assert.equal(install(d).installedSkills,28);assert.equal(status(d).managedSkills,28);assert.equal(status(d).managedAgents,14);assert.ok(fs.existsSync(path.join(d,'.opencode/skills/aid-backend-api-development/SKILL.md')))});
test('update preserves custom skills and refuses edited managed skills',t=>{const d=project(t);install(d);const custom=path.join(d,'.opencode/skills/custom/SKILL.md');fs.mkdirSync(path.dirname(custom),{recursive:true});fs.writeFileSync(custom,'custom');install(d,true);assert.equal(fs.readFileSync(custom,'utf8'),'custom');const p=path.join(d,'.opencode/skills/aid-backend-api-development/SKILL.md');fs.writeFileSync(p,'edited');assert.throws(()=>install(d,true),/preserved/);assert.equal(fs.readFileSync(p,'utf8'),'edited')});

test('Codex installs native TOML agents and Agent Skills without changing AGENTS.md',t=>{
 const d=project(t),agents='# Existing project instructions\nKeep this file unchanged.\n';
 fs.writeFileSync(path.join(d,'AGENTS.md'),agents);
 fs.mkdirSync(path.join(d,'.codex'),{recursive:true});
 fs.writeFileSync(path.join(d,'.codex/README.md'),'Existing Codex notes');
 const result=install(d,false,'codex'),state=status(d);
 assert.equal(result.installed,14);assert.equal(result.installedSkills,28);
 assert.equal(state.variant,'codex');assert.equal(state.rulebookInstalled,true);assert.equal(state.modified.length,0);
 const role=fs.readFileSync(path.join(d,'.codex/agents/aid-backend.toml'),'utf8');
 assert.match(role,/^name = "aid-backend"$/m);assert.match(role,/^developer_instructions = "/m);
 assert.ok(fs.existsSync(path.join(d,'.agents/skills/aid-backend-api-development/SKILL.md')));
 assert.equal(fs.readFileSync(path.join(d,'AGENTS.md'),'utf8'),agents);
 assert.equal(fs.readFileSync(path.join(d,'.codex/README.md'),'utf8'),'Existing Codex notes');
 install(d,true,'codex');assert.equal(status(d).modified.length,0);
 fs.unlinkSync(path.join(d,'AGENTS.md'));assert.equal(status(d).rulebookInstalled,false);
});
test('Codex requires an existing AGENTS.md and refuses before writing',t=>{
 const d=project(t);
 assert.throws(()=>install(d,false,'codex'),/requires an existing AGENTS\.md/);
 assert.equal(fs.existsSync(path.join(d,'.ai-agents')),false);
});

for(const [variant,folder] of [['claude','.claude'],['cursor','.cursor']])test(variant+' variant installs and updates',t=>{const d=project(t);assert.equal(install(d,false,variant).installedSkills,28);assert.equal(status(d).managedAgents,14);assert.equal(status(d).variant,variant);const text=fs.readFileSync(path.join(d,folder,'agents/aid-supervisor.md'),'utf8');assert.match(text,/name: aid-supervisor/);assert.doesNotMatch(text,/^permissions:/m);assert.equal(install(d,true).variant,variant);assert.throws(()=>install(d,true,'opencode'),/Variant change/)});
test('invalid variant fails before writing',t=>{const d=project(t);assert.throws(()=>install(d,false,'unknown'),/Unknown variant/);assert.equal(fs.existsSync(path.join(d,'.ai-agents')),false)});
