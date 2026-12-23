import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {commandFor,findExecutable,nativeExecutableName,runProcess,taskPrompt} from '../core/execution/adapters.mjs';
import {parseResult} from '../core/execution/result.mjs';
import {render} from '../variants/codex/index.mjs';
const reader={id:'analyst',role:'analyst',writer:false,allowedPaths:[],objective:'Analyze only'};
const writer={id:'frontend',role:'frontend',writer:true,allowedPaths:['frontend/pages/[id].vue'],objective:'Scoped edit'};
const source='---\nname: aid-analyst\ndescription: Review "quoted" \\ path\nmode: subagent\n---\nRead only. हिन्दी 😀\n';
const field=(toml,key)=>JSON.parse(toml.split('\n').find(l=>l.startsWith(key+' = ')).slice(key.length+3));
const result={workId:'WORK-1',taskId:'analyst',role:'aid-analyst',status:'passed',summary:'Fixture only',changedFiles:[],evidence:['Synthetic local process result'],findings:[],blockers:[],nextSteps:[]};

test('Codex constructs noninteractive read-only argv without permission bypass',()=>{
 const cmd=commandFor('codex',reader,taskPrompt('WORK-1',reader,'Inspect only'));
 assert.equal(cmd.command,'codex');assert.deepEqual(cmd.args.slice(0,9),['--ask-for-approval','never','exec','--ephemeral','--color','never','--sandbox','read-only',cmd.args.at(-1)]);
 assert.match(cmd.args.at(-1),/\.codex\/agents\/aid-analyst\.toml/);assert.match(cmd.args.at(-1),/Do not delegate, request escalations/);
 assert.ok(!cmd.args.includes('--json'));assert.ok(!cmd.args.includes('--full-auto'));assert.ok(!cmd.args.includes('--yolo'));
});
test('Codex writer preserves scoped role and reviewed model as a distinct argument',()=>{
 const cmd=commandFor('codex',writer,'fixture',{model:'gpt-test'});assert.equal(cmd.args[cmd.args.indexOf('--sandbox')+1],'workspace-write');assert.deepEqual(cmd.args.slice(-3,-1),['--model','gpt-test']);assert.match(cmd.args.at(-1),/aid-frontend\.toml/);
});
test('Codex refuses role traversal, mismatched flags, missing scopes and protected paths',()=>{
 for(const bad of [{...reader,role:'../../x'},{...reader,writer:true},{...reader,allowedPaths:['a']},{...writer,writer:false},{...writer,allowedPaths:[]},{...writer,allowedPaths:['.codex/config.toml']},{...writer,allowedPaths:['a','a']},{...reader,role:'supervisor'}])assert.throws(()=>commandFor('codex',bad,'x'),/Invalid Codex task scope/);
});
test('Codex custom read-only task retains its native role name and cannot become writer',()=>{
 const custom={...reader,role:'ui-ux',id:'custom-tourism',customAgent:{id:'tourism',digest:'a'.repeat(64)}};
 assert.match(commandFor('codex',custom,'x').args.at(-1),/aid-custom-tourism\.toml/);assert.throws(()=>commandFor('codex',{...custom,writer:true,allowedPaths:['a']},'x'),/Invalid native custom task/);
});
test('native Windows executable naming uses exe and never shell wrappers',()=>{
 assert.equal(nativeExecutableName('codex','win32'),'codex.exe');assert.equal(nativeExecutableName('codex.EXE','win32'),'codex.EXE');assert.equal(nativeExecutableName('codex','linux'),'codex');
 for(const bad of ['codex.cmd','codex.bat','codex.ps1','../codex','C:\\codex.exe'])assert.throws(()=>nativeExecutableName(bad,'win32'));
});
test('executable lookup rejects relative PATH and resolves trusted absolute Node path',()=>{
 assert.throws(()=>findExecutable('node',{PATH:'.'}),/not installed/);assert.equal(fs.realpathSync(findExecutable('node',{PATH:path.dirname(process.execPath)})),fs.realpathSync(process.execPath));
});
test('TOML rendering preserves Unicode and escapes DEL, quotes, backslashes and newlines',()=>{
 const input=source.replace('Read only.','Read only.\u007f');const toml=render('aid-analyst.toml',input);assert.equal(field(toml,'name'),'aid-analyst');assert.equal(field(toml,'description'),'Review "quoted" \\ path');assert.ok(field(toml,'developer_instructions').includes('Read only.\u007f हिन्दी 😀'));assert.ok(!toml.includes('\u007f'));assert.match(toml,/\\u007F/);assert.equal(toml,render('aid-analyst.toml',input.replaceAll('\n','\r\n')));
});
test('TOML rendering rejects unknown role, missing instructions and invalid Unicode',()=>{
 assert.throws(()=>render('aid-invented.toml',source),/Unknown Codex role/);assert.throws(()=>render('aid-analyst.toml',source.replace(/Read only[^\n]*\n/,'')),/Missing developer instructions/);assert.throws(()=>render('aid-analyst.toml',source+'\ud800'),/Invalid Unicode/);
});
test('offline process fixture keeps stderr separate and accepts only exact result',async t=>{
 const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'aid-pass4-'));t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
 const r=await runProcess(process.execPath,['-e',`process.stderr.write('fixture progress');process.stdout.write(${JSON.stringify(JSON.stringify(result))});`],{cwd});assert.equal(r.kind,'ok');assert.deepEqual(parseResult(r.stdout,'WORK-1',reader),result);
 assert.throws(()=>parseResult('progress\n'+r.stdout,'WORK-1',reader),/Malformed agent JSON/);assert.throws(()=>parseResult(JSON.stringify({...result,changedFiles:['.codex/config.toml']}),'WORK-1',reader),/outside scope/);
});
