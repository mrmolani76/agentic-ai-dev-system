#!/usr/bin/env node
// Opt-in adapter for an operator-reviewed Cursor sandbox backend. No host fallback.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const hash=b=>createHash('sha256').update(b).digest('hex');
const inside=(root,p)=>{const rel=path.relative(root,p);return rel===''||(!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep));};
const isObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const model=x=>typeof x==='string'&&x.length>0&&x.length<=256&&x===x.trim()&&!x.startsWith('-')&&!/[\x00-\x1f\x7f]/.test(x);
const keys=(obj,list)=>isObject(obj)&&Object.keys(obj).length===list.length&&list.every(k=>Object.hasOwn(obj,k));
export function reviewCursorArgs(args,allowedModels){
  // Match the framework's adapter exactly. Require explicit reviewed model; no implicit default.
  if(!Array.isArray(args)||args[0]!=='--print'||args[1]!=='--model'||!model(args[2])||!allowedModels.includes(args[2])||args[3]!=='--output-format'||args[4]!=='text')throw Error('Unexpected Cursor invocation or unapproved model');
  let i=5;if(args[i]==='--mode'){if(args[i+1]!=='ask')throw Error('Unsupported Cursor mode');i+=2;}
  if(args.length!==i+1||typeof args[i]!=='string'||!args[i].startsWith('Use installed role .cursor/agents/')||Buffer.byteLength(args[i])>1024*1024||args[i].includes('\0'))throw Error('Invalid task prompt');
  return [...args];
}
export function reviewPolicy(config){
  if(!keys(config,['backend','backendSha256','offlineLauncher','offlineLauncherSha256','models','allowSourceEgress','reviewedIsolation','reviewedHostManagedCredentials','reviewedDefaultDenyEgress'])||config.allowSourceEgress!==true||config.reviewedIsolation!==true||config.reviewedHostManagedCredentials!==true||config.reviewedDefaultDenyEgress!==true)throw Error('Explicit operator-reviewed isolation and source egress required');
  for(const [p,h] of [[config.backend,config.backendSha256],[config.offlineLauncher,config.offlineLauncherSha256]])if(typeof p!=='string'||!path.isAbsolute(p)||!sha(h))throw Error('Pinned external executable required');
  if(!Array.isArray(config.models)||!config.models.length||config.models.length>32||!config.models.every(model)||new Set(config.models).size!==config.models.length)throw Error('Explicit unique Cursor model allowlist required');
  return config;
}
function trusted(p,project,{executable=false,expected=null}={}){
  if(!path.isAbsolute(p)||fs.realpathSync(p)!==p||inside(project,p))throw Error('External canonical file required');
  const st=fs.lstatSync(p);if(!st.isFile()||st.nlink!==1||![0,process.getuid()].includes(st.uid)||(st.mode&0o022)||st.size>64*1024*1024)throw Error('Untrusted operator file');
  // Refuse writable ancestors, including non-sticky shared directories.
  for(let dir=path.dirname(p);;dir=path.dirname(dir)){const s=fs.lstatSync(dir);if(!s.isDirectory()||![0,process.getuid()].includes(s.uid)||(s.mode&0o022))throw Error('Untrusted operator directory');if(dir===path.dirname(dir))break;}
  const data=fs.readFileSync(p);if(expected!==null&&hash(data)!==expected)throw Error('Executable digest mismatch');if(executable)fs.accessSync(p,fs.constants.X_OK);return data;
}
export function selectInvocation(config,mode,command,args,workspace,cwd='.'){
  if(mode==='check'){
    if(cwd!=='.'&&(!/^[A-Za-z0-9_.\/-]+$/.test(cwd)||cwd.startsWith('/')||cwd.split('/').some(x=>!x||x==='.'||x==='..')))throw Error('Invalid check cwd');
    return {executable:config.offlineLauncher,digest:config.offlineLauncherSha256,args:['--workspace',workspace,'--',command,...args],env:{AID_SANDBOX_MODE:'check',AID_CHECK_CWD:cwd}};
  }
  if(mode!=='agent'||command!=='agent'||cwd!=='.')throw Error('Cursor-only backend; no fallback');
  return {executable:config.backend,digest:config.backendSha256,args:['--workspace',workspace,'--','agent',...reviewCursorArgs(args,config.models)],env:{AID_SANDBOX_MODE:'agent'}};
}
async function invoke(executable,args,env){
  return new Promise((resolve,reject)=>{
    const child=spawn(executable,args,{shell:false,stdio:['ignore','inherit','inherit'],env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8',...env}});
    child.once('error',reject);child.once('close',(code,signal)=>resolve(signal||code===null||[125,126,127].includes(code)?125:code));
  });
}
export async function main(){
  if(process.platform!=='linux'||!process.getuid||process.getuid()===0)throw Error('Linux non-root operator required');
  const [flag,workspace,separator,command,...args]=process.argv.slice(2);
  if(flag!=='--workspace'||separator!=='--'||!path.isAbsolute(workspace??'')||!(/^[A-Za-z0-9][A-Za-z0-9_.+-]*$/).test(command??''))throw Error('Invalid launcher invocation');
  if(fs.realpathSync(workspace)!==workspace||!fs.statSync(workspace).isDirectory()||path.basename(workspace)!=='checkout'||/[\x00-\x1f,]/.test(workspace))throw Error('Invalid checkout');
  const parts=workspace.split(path.sep),i=parts.lastIndexOf('.ai-agents');if(i<2)throw Error('Controller-owned checkout required');const project=parts.slice(0,i).join(path.sep);
  const self=fs.realpathSync(fileURLToPath(import.meta.url));trusted(self,project);const config=reviewPolicy(JSON.parse(trusted(self+'.json',project).toString('utf8')));
  const next=selectInvocation(config,process.env.AID_SANDBOX_MODE??'agent',command,args,workspace,process.env.AID_CHECK_CWD??'.');
  if(next.executable===self)throw Error('Recursive launcher refused');trusted(next.executable,project,{executable:true,expected:next.digest});
  return invoke(next.executable,next.args,next.env);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().then(code=>{process.exitCode=code;},()=>{console.error('Cursor isolation refused or uncertain; reconcile worker before retry');process.exitCode=125;});
