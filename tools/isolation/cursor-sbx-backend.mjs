#!/usr/bin/env node
// Reference local Docker Sandboxes backend. Operator-owned, outside checkout.
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const hash=b=>createHash('sha256').update(b).digest('hex');
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const beneath=(root,p)=>p===root||p.startsWith(root+path.sep);
const fields=['sbx','sbxSha256','audit','auditSha256','auditProfileSha256','home','models','template','versionSha256','policySha256','settingsSha256','emptyListSha256','reviewedExclusiveHost','reviewedCredentialScope','allowSourceEgress'];
export function validateConfig(c){
  if(!c||typeof c!=='object'||Array.isArray(c)||Object.keys(c).length!==fields.length||fields.some(k=>!Object.hasOwn(c,k)))throw Error('Exact backend policy required');
  for(const k of ['sbx','audit','home'])if(typeof c[k]!=='string'||!path.isAbsolute(c[k]))throw Error('Absolute operator path required');
  for(const k of ['sbxSha256','auditSha256','auditProfileSha256','versionSha256','policySha256','settingsSha256','emptyListSha256'])if(!sha(c[k]))throw Error('Reviewed SHA-256 required');
  if(!['reviewedExclusiveHost','reviewedCredentialScope','allowSourceEgress'].every(k=>c[k]===true))throw Error('Explicit operator review required');
  if(typeof c.template!=='string'||!/^[-A-Za-z0-9_.:/]+@sha256:[a-f0-9]{64}$/.test(c.template))throw Error('Pinned sandbox template required');
  if(!Array.isArray(c.models)||!c.models.length||c.models.length>32||new Set(c.models).size!==c.models.length||c.models.some(m=>typeof m!=='string'||!m.trim()||m!==m.trim()||m.startsWith('-')||m.length>256||/[\x00-\x1f\x7f]/.test(m)))throw Error('Explicit model allowlist required');
  return c;
}
export function validateArgs(argv,models){
  const [flag,workspace,sep,command,...args]=argv;
  if(flag!=='--workspace'||sep!=='--'||command!=='agent'||typeof workspace!=='string'||!path.isAbsolute(workspace)||/[\x00-\x1f,:]/.test(workspace)||path.basename(workspace)!=='checkout')throw Error('Only Cursor worker checkout allowed');
  if(args[0]!=='--print'||args[1]!=='--model'||!models.includes(args[2])||args[3]!=='--output-format'||args[4]!=='text')throw Error('Unexpected Cursor arguments');
  let i=5;if(args[i]==='--mode'){if(args[i+1]!=='ask')throw Error('Unsupported mode');i+=2;}
  if(args.length!==i+1||typeof args[i]!=='string'||!args[i].startsWith('Use installed role .cursor/agents/')||Buffer.byteLength(args[i])>1024*1024||args[i].includes('\0'))throw Error('Invalid prompt');
  return {workspace,args};
}
export function commandPlan(name,workspace,template,args,guestWorkspace){
  if(!/^aid-[a-f0-9]{32}$/.test(name))throw Error('Invalid sandbox name');
  if(!path.posix.isAbsolute(guestWorkspace)||/[\x00-\x1f]/.test(guestWorkspace)||guestWorkspace.split('/').some(x=>x==='..'||x==='.')||guestWorkspace==='/')throw Error('Invalid audited guest workspace');
  return {create:['create','--name',name,'--cpus','2','--memory','2g','--template',template,'cursor',workspace],inspect:['inspect',name,'--format','json'],execute:['exec','--no-progress','--workdir',guestWorkspace,name,'cursor-agent',...args],remove:['rm','--force',name]};
}
function trusted(p,project,{directory=false,digest=null,execute=false}={}){
  if(fs.realpathSync(p)!==p||beneath(project,p))throw Error('Canonical external operator path required');
  const st=fs.lstatSync(p);if((directory?!st.isDirectory():!st.isFile()||st.nlink!==1)||![0,process.getuid()].includes(st.uid)||(st.mode&0o022))throw Error('Unsafe external path');
  for(let d=path.dirname(p);;d=path.dirname(d)){const s=fs.lstatSync(d);if(!s.isDirectory()||![0,process.getuid()].includes(s.uid)||(s.mode&0o022))throw Error('Untrusted path ancestor');if(d===path.dirname(d))break;}
  if(directory)return;
  if(st.size>128*1024*1024)throw Error('External file too large');const data=fs.readFileSync(p);if(digest!==null&&hash(data)!==digest)throw Error('Pinned digest mismatch');if(execute)fs.accessSync(p,fs.constants.X_OK);return data;
}
// External auditor must independently parse exact installed CLI schema and reject extra mounts,
// sessions, ports, credentials, MCP, SSH forwarding, or unapproved effective egress rules.
export function auditResult(raw,name,workspace){
  const r=JSON.parse(raw);if(!r||r.approved!==true||r.name!==name||r.hostWorkspace!==workspace||typeof r.guestWorkspace!=='string'||Object.keys(r).length!==4)throw Error('Sandbox audit refused');return r.guestWorkspace;
}
export function lifecycle({config,workspace,args,name,run,audit}){
  const read=(argv)=>{const r=run(argv);if(r.code!==0)throw Error('Sandbox preflight failed');return r.stdout;};
  const baseline=()=>{for(const [argv,digest] of [[['version','--format','json'],config.versionSha256],[['policy','ls','--json'],config.policySha256],[['settings','ls','--format','json'],config.settingsSha256]])if(hash(read(argv))!==digest)throw Error('Reviewed sandbox baseline changed');};
  const list=()=>read(['ls','--format','json']);
  baseline();if(hash(list())!==config.emptyListSha256)throw Error('Dedicated empty sandbox host required');
  let plan=commandPlan(name,workspace,config.template,args,'/workspace');
  // On create uncertainty, leave the randomly named sandbox for operator reconciliation.
  if(run(plan.create).code!==0)throw Error('Sandbox creation uncertain');
  let result=null,clean=false;
  try{
    baseline();const inspected=read(plan.inspect);
    const effectivePolicy=()=>read(['policy','ls',name,'--json']);
    const policy=effectivePolicy();
    const guest=auditResult(audit({name,workspace,template:config.template,profileSha256:config.auditProfileSha256,inspect:JSON.parse(inspected),policy:JSON.parse(policy)}),name,workspace);
    plan=commandPlan(name,workspace,config.template,args,guest);
    baseline();if(hash(effectivePolicy())!==hash(policy))throw Error('Effective sandbox policy changed before execution');
    result=run(plan.execute); // buffer stdout until cleanup confirmed
    baseline();if(hash(effectivePolicy())!==hash(policy))throw Error('Effective sandbox policy changed during execution');
  }finally{
    // No global prune/reset, no host execution, no removal of another sandbox.
    if(run(plan.remove).code===0&&hash(list())===config.emptyListSha256)clean=true;
  }
  if(!clean||!result||!Number.isInteger(result.code)||result.code<0||result.code>124)throw Error('Sandbox execution or cleanup uncertain');
  return result;
}
export function main(argv=process.argv.slice(2)){
  if(process.platform!=='linux'||!process.getuid||process.getuid()===0)throw Error('Non-root Linux required');
  const workspace=argv[1];if(typeof workspace!=='string'||fs.realpathSync(workspace)!==workspace||!fs.lstatSync(workspace).isDirectory())throw Error('Invalid worker workspace');
  const parts=workspace.split(path.sep),i=parts.lastIndexOf('.ai-agents');if(i<2)throw Error('Controller checkout required');const project=parts.slice(0,i).join(path.sep);
  const self=fs.realpathSync(fileURLToPath(import.meta.url));trusted(self,project);const c=validateConfig(JSON.parse(trusted(self+'.json',project).toString('utf8')));const parsed=validateArgs(argv,c.models);
  trusted(c.sbx,project,{digest:c.sbxSha256,execute:true});trusted(c.audit,project,{digest:c.auditSha256,execute:true});trusted(c.home,project,{directory:true});
  if((fs.statSync(c.home).mode&0o077)!==0||fs.statSync(c.home).uid!==process.getuid())throw Error('Private operator HOME required');
  const env={PATH:'/usr/bin:/bin',LANG:'C.UTF-8',HOME:c.home};
  const invoke=(file,args,input)=>{const r=spawnSync(file,args,{cwd:c.home,env,shell:false,input,encoding:null,timeout:120000,maxBuffer:1024*1024});if(r.error||r.signal||r.status===null)throw Error('Sandbox command termination uncertain');return {code:r.status,stdout:r.stdout??Buffer.alloc(0)};};
  const name='aid-'+randomUUID().replaceAll('-','');
  const result=lifecycle({config:c,...parsed,name,run:args=>invoke(c.sbx,['--no-input',...args]),audit:input=>{const r=invoke(c.audit,[],Buffer.from(JSON.stringify(input)));if(r.code!==0)throw Error('Audit failed');return r.stdout.toString('utf8');}});
  process.stdout.write(result.stdout);return result.code;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{process.exitCode=main();}catch{console.error('Cursor sandbox backend refused or uncertain; inspect retained sandboxes before retry');process.exitCode=125;}}
