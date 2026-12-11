import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const limit=1024*1024;
async function request(url,{method='GET',token=null,body=null}={}){
  const headers={Accept:'application/json','User-Agent':'aid-release-controller'};
  if(token)headers.Authorization='Bearer '+token;
  if(url.startsWith('https://api.github.com/')){headers.Accept='application/vnd.github+json';headers['X-GitHub-Api-Version']='2022-11-28';}
  if(body!==null)headers['Content-Type']='application/json';
  const response=await fetch(url,{method,headers,body:body===null?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(30000)});
  if(response.status===404){await response.body?.cancel();return null;}
  if(!response.ok){await response.body?.cancel();throw Error('Remote request failed: HTTP '+response.status);}
  const chunks=[];let size=0;for await(const chunk of response.body??[]){size+=chunk.length;if(size>limit)throw Error('Remote response too large');chunks.push(Buffer.from(chunk));}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function secret(key){const value=process.env[key];if(typeof value!=='string'||!value||value.length>4096||/[\s\x00-\x1f\x7f]/.test(value))throw Error('Operator credential required: '+key);return value;}
export async function githubRelease(spec,{create=false}={}){
  const token=secret('AID_GITHUB_RELEASE_TOKEN'),url='https://api.github.com/repos/'+spec.repository;
  const repo=await request(url,{token});if(repo?.full_name?.toLowerCase()!==spec.repository.toLowerCase())throw Error('GitHub repository identity not confirmed');
  const lookup=url+'/releases/tags/'+encodeURIComponent(spec.tag);
  const existing=await request(lookup,{token});if(!create)return existing;
  if(existing!==null)throw Error('Release already exists; no overwrite');
  const result=await request(url+'/releases',{method:'POST',token,body:{tag_name:spec.tag,target_commitish:spec.head,name:spec.title,body:spec.notes,draft:false,prerelease:spec.prerelease,generate_release_notes:false}});
  const current=await request(lookup,{token});
  if(!result||!Number.isSafeInteger(result.id)||current?.id!==result.id||current.tag_name!==spec.tag||current.name!==spec.title||current.body!==spec.notes||current.draft!==false||current.prerelease!==spec.prerelease)throw Error('GitHub Release confirmation failed');
  return {releaseId:current.id,tag:current.tag_name};
}
export async function npmVersion(spec){
  return request('https://registry.npmjs.org/'+encodeURIComponent(spec.name)+'/'+encodeURIComponent(spec.version));
}
export function npmExecutable(root,config){
  const p=config.releaseNpmPath;if(typeof p!=='string'||!path.isAbsolute(p)||fs.realpathSync(p)!==p)throw Error('Reviewed absolute npm executable required');
  const rel=path.relative(root,p);if(!rel||(!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel)))throw Error('npm executable must be outside project');
  const s=fs.statSync(p);if(!s.isFile()||s.mode&0o022||(typeof process.getuid==='function'&&![0,process.getuid()].includes(s.uid)))throw Error('Untrusted npm executable');
  const digest=createHash('sha256').update(fs.readFileSync(p)).digest('hex');if(digest!==config.releaseNpmSha256)throw Error('npm executable digest mismatch');fs.accessSync(p,fs.constants.X_OK);return {path:p,digest};
}
// Operator-owned npm installation and its Node runtime are trusted dependencies.
// Execute only a separately approved exact tarball, with lifecycle scripts off.
export async function publishNpm(spec,bytes,config,root){
  const npm=npmExecutable(root,config);if(npm.path!==spec.npmPath||npm.digest!==spec.npmDigest)throw Error('npm executable changed');
  const token=secret('AID_NPM_PUBLISH_TOKEN');if(await npmVersion(spec)!==null)throw Error('Package version already exists');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aid-publish-'));fs.chmodSync(dir,0o700);
  try{
    const tar=path.join(dir,'reviewed.tgz'),user=path.join(dir,'npmrc'),global=path.join(dir,'global-npmrc');
    fs.writeFileSync(tar,bytes,{flag:'wx',mode:0o600});fs.writeFileSync(user,'//registry.npmjs.org/:_authToken=${NODE_AUTH_TOKEN}\n',{flag:'wx',mode:0o600});fs.writeFileSync(global,'',{flag:'wx',mode:0o600});
    const r=spawnSync(npm.path,['publish',tar,'--ignore-scripts','--registry=https://registry.npmjs.org/','--access=public','--tag='+spec.distTag,'--userconfig='+user,'--globalconfig='+global,'--cache='+path.join(dir,'cache'),'--no-audit','--no-fund','--no-update-notifier'],{cwd:dir,shell:false,stdio:'ignore',timeout:120000,env:{PATH:process.env.PATH??'/usr/bin:/bin',HOME:dir,LANG:'C.UTF-8',NODE_AUTH_TOKEN:token}});
    if(r.error||r.signal||r.status!==0)throw Error('npm publication outcome uncertain');
    const found=await npmVersion(spec);if(found?.name!==spec.name||found?.version!==spec.version||found?.dist?.integrity!==spec.integrity)throw Error('Registry confirmation failed');
    return {name:spec.name,version:spec.version,integrity:spec.integrity};
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
