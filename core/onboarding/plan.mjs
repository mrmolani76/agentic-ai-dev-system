import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {install,readState,version} from '../../src/install.mjs';
import {variants} from '../../variants/index.mjs';
import {validPath} from '../execution/plan.mjs';
import {resolveForProject} from '../profiles/resolve.mjs';
import {selectOnboardingModules} from '../profiles/discover.mjs';

const markers=['package.json','composer.json','artisan','nest-cli.json','next.config.js','next.config.mjs','next.config.ts','nuxt.config.js','nuxt.config.ts','pyproject.toml','requirements.txt','setup.py','pubspec.yaml','package-lock.json','npm-shrinkwrap.json','pnpm-lock.yaml','yarn.lock','bun.lock','bun.lockb','composer.lock'];
const ruleMarkers=['AGENTS.md','CLAUDE.md','.claude','.cursor','.opencode','.codex','.agents','.github'];
const managerMarkers={npm:['package-lock.json','npm-shrinkwrap.json'],pnpm:['pnpm-lock.yaml'],yarn:['yarn.lock'],bun:['bun.lock','bun.lockb']};
const packageManagerNames=Object.keys(managerMarkers);
const stat=p=>{try{return fs.lstatSync(p);}catch(e){if(e.code==='ENOENT')return null;throw e;}};
const regular=st=>st?.isFile()&&st.nlink===1;
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function moduleRoot(root,rel){
  if(rel==='.')return root;
  if(!validPath(rel)||! /^[A-Za-z0-9_.\/-]+$/.test(rel))throw Error('Invalid module path: '+rel);
  let p=root;
  for(const part of rel.split('/')){
    if(/^\.(?:codex|agents)$/i.test(part))throw Error('Protected module path: '+rel);
    p=path.join(p,part);const st=stat(p);
    if(!st?.isDirectory()||st.isSymbolicLink())throw Error('Module must be an existing non-symlink directory: '+rel);
    if(stat(path.join(p,'.git')))throw Error('Nested Git checkout requires separate onboarding: '+rel);
  }
  return p;
}
function inspectModule(root,rel,requestedPackageManager=null){
  const dir=moduleRoot(root,rel),present=[],blockers=[];
  for(const name of markers){
    const st=stat(path.join(dir,name));if(!st)continue;
    if(!regular(st)||(['package.json','composer.json'].includes(name)&&st.size>1024*1024)){blockers.push('Unsafe or oversized framework marker: '+name);continue;}
    present.push(name);
  }
  const managers=Object.entries(managerMarkers).filter(([,names])=>names.some(n=>present.includes(n))).map(([name])=>name);
  const hasPackageManifest=present.includes('package.json');
  const selectedPackageManager=hasPackageManifest?(requestedPackageManager??(managers.length===1?managers[0]:null)):null;
  if(hasPackageManifest&&requestedPackageManager&&managers.length&&!managers.includes(requestedPackageManager)){
    blockers.push(`Selected package manager ${requestedPackageManager} does not match the detected lockfiles`);
  }
  if(managers.length>1&&!selectedPackageManager)blockers.push('Conflicting JavaScript lockfiles; select the intended package manager');
  let scripts=[];
  if(present.includes('package.json')){
    try{const pkg=JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8'));if(!pkg||typeof pkg!=='object'||Array.isArray(pkg))throw Error('Invalid manifest');scripts=Object.keys(pkg.scripts??{}).sort().filter(n=>['test','test:e2e','lint','build'].includes(n));}catch{blockers.push('Invalid package.json; review before integration');}
  }
  const detected=blockers.some(b=>b.startsWith('Unsafe'))?[]:resolveForProject(dir).detected;
  const profiles=detected.map(({id,confidence,signals,profile,error})=>({id,confidence,signals,roles:profile?.roles??[],protectedPaths:profile?.protectedPaths??[],limitations:profile?.limitations??[],...(error?{error}:{})}));
  const checks=detected.flatMap(({profile})=>(profile?.checks??[]).map(c=>{
    const warnings=['Review command and dependencies in a disposable isolated development checkout'];
    if(profile.id==='laravel')warnings.push('Verify disposable database and prevent access to existing development or production databases');
    const argv=c.argv[0]==='npm'&&selectedPackageManager?[selectedPackageManager,...c.argv.slice(1)]:c.argv;
    if(c.argv[0]==='npm'){
      const script=c.argv[1]==='test'?'test':c.argv[2];
      if(!scripts.includes(script))warnings.push('Expected package script is not declared');
      if(managers.length>1&&selectedPackageManager)warnings.push(`Multiple lockfiles remain; selected ${selectedPackageManager}. No lockfile will be changed.`);
      else if(!selectedPackageManager)warnings.push('Package manager must be reviewed; do not execute the npm candidate automatically');
    }
    return {profileId:profile.id,cwd:rel,kind:c.kind??'unit',argv,required:c.required!==false,acceptanceCriteria:c.acceptanceCriteria??'',warnings};
  }));
  return {path:rel,markers:present,packageManagers:managers,selectedPackageManager,profiles,checks,blockers,reviewRequired:!profiles.length||profiles.some(p=>p.confidence!=='high'||p.error)||profiles.length>1||managers.length>1||checks.some(c=>c.warnings.length>1)};
}
/** Read-only preparation. No install, database, agent, shell, network or check is run. */
export function onboardingPlan(dir,{variant,modules=[],packageManager}={}){
  const root=fs.realpathSync(dir);if(!stat(root)?.isDirectory())throw Error('Project directory required');
  if(variant!==undefined&&!variants.includes(variant))throw Error('Unknown variant');
  if(packageManager!==undefined&&!packageManagerNames.includes(packageManager))throw Error('Unknown package manager');
  const selection=selectOnboardingModules(root,modules);
  const blockers=[],reviews=[...selection.warnings];
  const projectModules=selection.paths.map(rel=>inspectModule(root,rel,packageManager??null));
  for(const m of projectModules){blockers.push(...m.blockers.map(b=>`${m.path}: ${b}`));if(m.reviewRequired)reviews.push(`Review technology/check selection for ${m.path}`);}
  const existingRules=ruleMarkers.filter(n=>stat(path.join(root,n)));
  if(existingRules.length)reviews.push('Review existing agent rules and CI policy; never overwrite unmanaged instructions');
  if(!stat(path.join(root,'.git')))reviews.push('Confirm project root and create a separate development Git worktree before install');
  const configDir=stat(path.join(root,'.ai-agents'));
  let installPreview=null,selected=variant??'opencode',operation='init';
  try{
    if(configDir&&(!configDir.isDirectory()||configDir.isSymbolicLink()))throw Error('Unsafe controller directory');
    if(configDir&&stat(path.join(root,'.ai-agents/manifest.json'))){operation='update';const state=readState(root);selected=variant??state.variant??'opencode';}
    installPreview=install(root,operation==='update',selected,{preview:true});
  }catch(e){blockers.push('Installer preflight: '+e.message);}
  const plan={version,variant:selected,operation,root,packageManager:packageManager??null,modules:projectModules,existingRules,installation:installPreview,blockers,reviews,executionAuthorized:false,liveValidated:false,requirements:['Review exact module and writer paths','Use isolated development worktree and reviewed sandbox launcher','Keep existing databases and volumes intact; use disposable test data','Review local check definitions and package manager','Keep GitHub shipping, production and live email disabled during onboarding']};
  return {...plan,state:blockers.length?'blocked':'review-required',proposalDigest:digest(plan)};
}
export function onboardingCLI(root,args){
  const [cmd,...rest]=args;if(cmd!=='plan')throw Error('onboard plan [--variant opencode|claude|cursor|codex] [--module PATH ...] [--package-manager npm|pnpm|yarn|bun]');
  let variant,packageManager;const modules=[];
  for(let i=0;i<rest.length;i++){
    const flag=rest[i],value=rest[i+1];if(!value||value.startsWith('--'))throw Error('Missing onboarding option value');
    if(flag==='--variant'&&variant===undefined)variant=value;
    else if(flag==='--module')modules.push(value);
    else if(flag==='--package-manager'&&packageManager===undefined)packageManager=value;
    else throw Error('Unknown or duplicate onboarding option');
    i++;
  }
  return onboardingPlan(root,{variant,modules,packageManager});
}
