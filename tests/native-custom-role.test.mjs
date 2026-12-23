import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {install,status} from '../src/install.mjs';
import {commandFor} from '../core/execution/adapters.mjs';
const profile={id:'audit2',baseRole:'ui-ux',guidance:'Review accessibility.'};
for(const variant of ['opencode','claude','cursor','codex'])test(`${variant} native specialization install and revocation`,t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'aid-native-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 if(variant==='codex')fs.writeFileSync(path.join(root,'AGENTS.md'),'# Existing Codex rules\n');
 install(root,false,variant);
 const cfg=path.join(root,'.ai-agents/project.json'),config=JSON.parse(fs.readFileSync(cfg));
 config.customAgents=[profile];fs.writeFileSync(cfg,JSON.stringify(config));
 assert.ok(status(root).modified.length);install(root,true);assert.deepEqual(status(root).modified,[]);
 const extension=variant==='codex'?'toml':'md';
 const p=path.join(root,`.${variant}/agents/aid-custom-audit2.${extension}`),text=fs.readFileSync(p,'utf8');
 assert.match(text,/aid-ui-ux/);assert.match(text,/Review accessibility/);
 if(variant==='claude'){assert.match(text,/tools: Read, Grep, Glob, Skill/);assert.doesNotMatch(text,/tools:.*(?:Edit|Write|Bash|Agent)/);}
 if(variant==='cursor')assert.match(text,/readonly: true/);
 if(variant==='codex')assert.match(text,/^name = "aid-custom-audit2"$/m);
 if(variant==='opencode')assert.match(text,/action: "edit"\n    resource: "\*"\n    effect: "deny"/);
 const task={role:'ui-ux',writer:false,allowedPaths:[],customAgent:{id:'audit2'}};
 assert.match(commandFor(variant,task,'prompt').args.join(' '),/aid-custom-audit2/);
 config.customAgents=[];fs.writeFileSync(cfg,JSON.stringify(config));assert.ok(status(root).modified.length);
 assert.throws(()=>install(root,true),/Obsolete or unmanaged/);fs.unlinkSync(p);install(root,true);assert.deepEqual(status(root).modified,[]);
});
