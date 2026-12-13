import {nativeRolePolicy,nativeCustomName,customSource,supervisorSource} from '../core/roles/native.mjs';
import {assertNoInstallTransaction,installTransaction,isManagedInstallerPath} from './install-transaction.mjs';
import {adapter} from '../variants/index.mjs';
import {assertRuntimeStateLocal} from './runtime-git.mjs';
import {rulebookTargets,assertDevelopmentPolicy} from './rulebook.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const base = fileURLToPath(new URL('../', import.meta.url));
export const version = JSON.parse(fs.readFileSync(path.join(base,'package.json'))).version;
const hash = data => createHash('sha256').update(data).digest('hex');
const agentRoot = path.join(base,'agents');
const roleDirs = () => fs.readdirSync(agentRoot,{withFileTypes:true}).filter(x=>x.isDirectory()&&/^[a-z-]+$/.test(x.name)&&fs.existsSync(path.join(agentRoot,x.name,'agent.md'))).map(x=>x.name).sort();
export const roles = () => roleDirs().map(name=>'aid-'+name+'.md');
const agentSource = name => path.join(agentRoot,name.slice(4,-3),'agent.md');
function safe(root, rel){
 const full=path.resolve(root,rel); if(!full.startsWith(root+path.sep)) throw Error('Unsafe path: '+rel);
 let p=root; for(const seg of path.relative(root,full).split(path.sep)){p=path.join(p,seg);try{if(fs.lstatSync(p).isSymbolicLink())throw Error('Symlink refused: '+p)}catch(e){if(e.code!=='ENOENT')throw e}}
 return full;
}
function readManaged(file){const st=fs.lstatSync(file);if(!st.isFile()||st.nlink!==1||st.size>4*1024*1024)throw Error('Unsafe or oversized managed file: '+path.basename(file));return fs.readFileSync(file);}
function readManagedJSON(file){const data=readManaged(file);try{return JSON.parse(data.toString('utf8'));}catch{throw Error('Invalid managed JSON: '+path.basename(file));}}
export function readState(root){
 const state=readManagedJSON(safe(root,'.ai-agents/manifest.json'));
 if(!state||!state.files||typeof state.files!=='object'||Array.isArray(state.files)||Object.keys(state.files).length>2000||Object.entries(state.files).some(([rel,digest])=>!isManagedInstallerPath(rel)||typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest)))throw Error('Invalid managed-file manifest; review before proceeding');
 return state;
}
export function install(dir, update=false, variant,{preview=false}={}){
 const root=fs.realpathSync(dir); const manifestPath=safe(root,'.ai-agents/manifest.json'); const configPath=safe(root,'.ai-agents/project.json');
 assertNoInstallTransaction(root);
 assertRuntimeStateLocal(root);
 const old=fs.existsSync(manifestPath)?readState(root):null;
 const selected=variant??old?.variant??'opencode';const target=adapter(selected);
 if(old&&selected!==(old.variant??'opencode'))throw Error('Variant change requires a separate project or migration');
 if(update&&!old)throw Error('Run init first');
 if(!update&&old)throw Error('Already installed; use update');
 const config=fs.existsSync(configPath)?projectConfig(root):{project:path.basename(root),mode:'development',production:false,githubShipping:false,customAgents:[],maxConcurrentWriters:1,maxRetries:3};
 if(preview){assertDevelopmentPolicy(config);if(config.emailShipping===true||config.workflowNotifications===true)throw Error('Disable notification and email shipping before onboarding');}
 const policy=nativeRolePolicy(config),customPrefix=target.root+'/agents/aid-custom-';
 const expectedCustom=new Set(policy.profiles.map(m=>customPrefix+m.id+(target.agentExtension??'.md')));
 // Removal is operator-controlled. Refuse to keep an obsolete native agent active.
 assertCustomDirectory(root,target,expectedCustom,old?.files??{});
 const files={};const pending=[];
 const stage=(rel,source,transform)=>{
  const dest=safe(root,rel),raw=fs.readFileSync(source),data=transform?Buffer.from(transform(raw.toString('utf8'))):raw;
  if(Object.hasOwn(files,rel))throw Error('Duplicate managed path: '+rel);
  if(fs.existsSync(dest)&&hash(readManaged(dest))!==old?.files?.[rel])throw Error('Existing or locally modified agent/skill preserved: '+rel);
  files[rel]=hash(data);pending.push([dest,data]);
 };
 for(const rule of rulebookTargets(selected)){
  if(rule.external){
   const external=safe(root,rule.path);
   if(!fs.existsSync(external))throw Error('Codex requires an existing AGENTS.md; the adapter will not create or overwrite it');
   readManaged(external);continue
  }
  stage(rule.path,path.join(base,'AGENTS.md'),rule.render);
 }
 let installedSkills=0;
 for(const name of roles()){
  const nativeName=name.replace(/\.md$/,target.agentExtension??'.md');
  stage(target.root+'/agents/'+nativeName,agentSource(name),source=>target.render(nativeName,name==='aid-supervisor.md'?supervisorSource(source,policy):source));
  const role=name.slice(4,-3),dir=path.join(agentRoot,role,'skills');
  if(!fs.existsSync(dir))continue;
  for(const item of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
   if(!item.isDirectory()||!item.name.startsWith('aid-'+role+'-')||!/^aid-[a-z-]+$/.test(item.name))continue;
   stage((target.skillsRoot??target.root)+'/skills/'+item.name+'/SKILL.md',path.join(dir,item.name,'SKILL.md'));installedSkills++;
  }
 }
 for(const m of policy.profiles){
  const name=nativeCustomName(m.id)+(target.agentExtension??'.md');
  stage(target.root+'/agents/'+name,agentSource('aid-'+m.baseRole+'.md'),source=>target.render(name,customSource(source,m),{baseRole:m.baseRole}));
 }
 // Removed upstream core roles are deliberately preserved; obsolete custom files must be removed by the operator.
 const retained=Object.keys(old?.files??{}).filter(x=>!Object.hasOwn(files,x)&&!x.startsWith(customPrefix));
 for(const rel of retained){safe(root,rel);files[rel]=old.files[rel]}
 if(!fs.existsSync(configPath))pending.push([configPath,Buffer.from(JSON.stringify(config,null,2)+'\n')]);
 pending.push([manifestPath,Buffer.from(JSON.stringify({version,variant:selected,files,rolePolicyDigest:policy.digest},null,2)+'\n')]);
 const changes=installTransaction(root,pending,{preview});
 return {...(preview?{preview:true,changes}:{}),version,variant:selected,installed:roles().length,installedSkills,retained,customAgents:policy.profiles.map(m=>m.id),rolePolicyDigest:policy.digest};
}
function assertCustomDirectory(root,target,expected,managed){
 const dir=safe(root,target.root+'/agents');if(!fs.existsSync(dir))return;
 for(const item of fs.readdirSync(dir,{withFileTypes:true})){
  if(!item.name.toLowerCase().startsWith('aid-custom-'))continue;
  const rel=target.root+'/agents/'+item.name;
  if(!item.isFile()||!expected.has(rel)||!Object.hasOwn(managed,rel))throw Error('Obsolete or unmanaged custom native agent; review and remove or move it outside agent directory: '+rel);
 }
}
export function status(dir){
 const root=fs.realpathSync(dir);assertNoInstallTransaction(root);const m=readState(root),selected=m.variant??'opencode',target=adapter(selected);
 const policy=nativeRolePolicy(projectConfig(root)),expected=new Set(policy.profiles.map(p=>target.root+'/agents/'+nativeCustomName(p.id)+(target.agentExtension??'.md')));
 const modified=Object.entries(m.files).filter(([rel,digest])=>{const p=safe(root,rel);return !fs.existsSync(p)||hash(readManaged(p))!==digest}).map(([rel])=>rel);
 // Existing default installations must be updated once to bind their role policy.
 if(m.rolePolicyDigest!==policy.digest)modified.push('.ai-agents/project.json (role policy changed; run update)');
 for(const rel of expected)if(!Object.hasOwn(m.files,rel))modified.push(rel);
 try{assertCustomDirectory(root,target,expected,m.files);}catch(err){modified.push(err.message);}
 const skillsRoot=target.skillsRoot??target.root;
 const rulebookInstalled=rulebookTargets(selected).every(r=>{
  if(!r.external)return Object.hasOwn(m.files,r.path);
  try{const p=safe(root,r.path),st=fs.lstatSync(p);return st.isFile()&&st.nlink===1}catch(e){if(e.code==='ENOENT')return false;throw e}
 });
 return {version:m.version,variant:selected,rulebookInstalled,managedAgents:Object.keys(m.files).filter(p=>p.startsWith(target.root+'/agents/')).length,managedSkills:Object.keys(m.files).filter(p=>p.startsWith(skillsRoot+'/skills/')).length,customAgents:policy.profiles.map(p=>p.id),rolePolicyDigest:policy.digest,modified};
}
export function projectConfig(dir){return readManagedJSON(safe(fs.realpathSync(dir),'.ai-agents/project.json'))}
