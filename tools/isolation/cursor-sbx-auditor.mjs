#!/usr/bin/env node
// Strict reference auditor. A reviewed profile must describe the actual installed CLI schema.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {createHash} from 'node:crypto';
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const fail=()=>{throw Error('Missing, ambiguous or changed sandbox security evidence');};
const absolute=p=>typeof p==='string'&&path.posix.isAbsolute(p)&&p!=='/'&&path.posix.normalize(p)===p&&!/[\x00-\x1f\x7f]/.test(p);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
// No arbitrary expressions, wildcards, defaults or ignored fields.
function expand(value,bindings,depth=0){
  if(depth>40)fail();
  if(exact(value,['$aid'])){if(!Object.hasOwn(bindings,value.$aid))fail();return bindings[value.$aid];}
  if(Array.isArray(value))return value.map(v=>expand(v,bindings,depth+1));
  if(obj(value))return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,expand(v,bindings,depth+1)]));
  return value;
}
function at(root,parts){
  if(!Array.isArray(parts)||!parts.length||parts.length>30)fail();
  let v=root;for(const k of parts){if(typeof k!=='string'||!k||['__proto__','constructor','prototype'].includes(k)||v===null||typeof v!=='object'||!Object.hasOwn(v,k)||(Array.isArray(v)&&!(/^(0|[1-9][0-9]*)$/.test(k))))fail();v=v[k];}return v;
}
const fields=['name','hostWorkspace','guestWorkspace','agent','template','agentDigest','mounts','mountWritable','ports','sessions','hostHelpers','mcp','sshForwarding','rawCredentials','credentialServices','defaultDeny','udpEnabled','networkRules'];
export function audit(input,profile){
  if(!exact(input,['name','workspace','template','profileSha256','inspect','policy'])||!/^aid-[a-f0-9]{32}$/.test(input.name)||!absolute(input.workspace)||path.posix.basename(input.workspace)!=='checkout'||!input.workspace.includes('/.ai-agents/')||!digest(input.profileSha256)||!obj(input.inspect)||!(obj(input.policy)||Array.isArray(input.policy)))fail();
  if(!exact(profile,['format','reviewedActualSchema','reviewedCredentialBindings','reviewedEffectivePolicy','template','agentDigest','guestWorkspace','credentialServices','networkRules','expected','facts'])||profile.format!==1||profile.reviewedActualSchema!==true||profile.reviewedCredentialBindings!==true||profile.reviewedEffectivePolicy!==true)fail();
  if(typeof profile.template!=='string'||!/^[-A-Za-z0-9_.:/]+@sha256:[a-f0-9]{64}$/.test(profile.template)||profile.template!==input.template||!digest(profile.agentDigest)||!absolute(profile.guestWorkspace))fail();
  // Narrow reference profile: only Cursor credential bindings, explicitly listed HTTPS rules.
  if(!Array.isArray(profile.credentialServices)||!profile.credentialServices.length||profile.credentialServices.length>8||new Set(profile.credentialServices).size!==profile.credentialServices.length||profile.credentialServices.some(s=>typeof s!=='string'||!/^cursor(?:[-_.][a-z0-9]+)*$/.test(s)))fail();
  if(!Array.isArray(profile.networkRules)||!profile.networkRules.length||profile.networkRules.length>32)fail();
  for(const r of profile.networkRules){
    if(!exact(r,['host','port','protocol','methods','paths'])||typeof r.host!=='string'||!/^([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:[a-z]{2,})$/.test(r.host)||r.port!==443||r.protocol!=='https'||!Array.isArray(r.methods)||!r.methods.length||r.methods.some(m=>!['GET','POST'].includes(m))||new Set(r.methods).size!==r.methods.length||!Array.isArray(r.paths)||!r.paths.length||r.paths.some(p=>typeof p!=='string'||!/^\/[A-Za-z0-9_./-]+$/.test(p)||p.split('/').includes('..'))||new Set(r.paths).size!==r.paths.length)fail();
  }
  // Exact reviewed snapshots reject added fields/rules, not just known bad fields.
  const observed={inspect:input.inspect,policy:input.policy};
  if(!exact(profile.expected,['inspect','policy'])||!isDeepStrictEqual(observed,expand(profile.expected,{name:input.name,workspace:input.workspace})))fail();
  if(!exact(profile.facts,fields))fail();
  const seen=new Set();const fact={};
  for(const field of fields){const loc=profile.facts[field];if(!Array.isArray(loc)||!['inspect','policy'].includes(loc[0])||loc.length<2)fail();const key=JSON.stringify(loc);if(seen.has(key))fail();seen.add(key);fact[field]=at(observed,loc);}
  // Facts are mapped to real schema fields by the trusted reviewer, never fabricated by this tool.
  // Mount list must explicitly contain only the worker's one host/guest mapping.
  if(fact.name!==input.name||fact.hostWorkspace!==input.workspace||fact.guestWorkspace!==profile.guestWorkspace||fact.agent!=='cursor'||fact.template!==profile.template||fact.agentDigest!==profile.agentDigest||!Array.isArray(fact.mounts)||fact.mounts.length!==1||fact.mountWritable!==true)fail();
  // The host/guest/writable mappings must point into that very mount, not an unrelated path.
  const mount=profile.facts.mounts;
  for(const field of ['hostWorkspace','guestWorkspace','mountWritable']){const loc=profile.facts[field];if(loc.length<=mount.length+1||!mount.every((p,i)=>loc[i]===p)||loc[mount.length]!=='0')fail();}
  for(const field of ['ports','sessions','hostHelpers','mcp','rawCredentials'])if(!Array.isArray(fact[field])||fact[field].length!==0)fail();
  if(fact.sshForwarding!==false||fact.defaultDeny!==true||fact.udpEnabled!==false||!isDeepStrictEqual(fact.credentialServices,profile.credentialServices)||!isDeepStrictEqual(fact.networkRules,profile.networkRules))fail();
  // Policy facts must originate from the sandbox-scoped policy, not a global settings claim.
  for(const field of ['defaultDeny','udpEnabled','networkRules'])if(profile.facts[field][0]!=='policy')fail();
  return {approved:true,name:input.name,hostWorkspace:input.workspace,guestWorkspace:profile.guestWorkspace};
}
function trusted(file,project){
  if(fs.realpathSync(file)!==file||file===project||file.startsWith(project+path.sep))fail();
  const s=fs.lstatSync(file);if(!s.isFile()||s.nlink!==1||s.size>1024*1024||![0,process.getuid()].includes(s.uid)||(s.mode&0o022))fail();
  for(let d=path.dirname(file);;d=path.dirname(d)){const st=fs.lstatSync(d);if(!st.isDirectory()||![0,process.getuid()].includes(st.uid)||(st.mode&0o022))fail();if(d===path.dirname(d))break;}
  return fs.readFileSync(file,'utf8');
}
function main(){
  if(process.platform!=='linux'||!process.getuid||process.getuid()===0)fail();
  const chunks=[];let size=0;for(;;){const b=Buffer.alloc(65536),n=fs.readSync(0,b,0,b.length,null);if(!n)break;size+=n;if(size>2*1024*1024)fail();chunks.push(b.subarray(0,n));}
  const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!absolute(input?.workspace))fail();
  const parts=input.workspace.split('/'),i=parts.lastIndexOf('.ai-agents');if(i<2)fail();const project=parts.slice(0,i).join('/');
  const self=fs.realpathSync(fileURLToPath(import.meta.url));trusted(self,project);const bytes=trusted(self+'.json',project);if(createHash('sha256').update(bytes,'utf8').digest('hex')!==input.profileSha256)fail();const profile=JSON.parse(bytes);
  process.stdout.write(JSON.stringify(audit(input,profile))+'\n');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{main();}catch{console.error('Sandbox audit denied: review schema and effective policy');process.exitCode=125;}}
