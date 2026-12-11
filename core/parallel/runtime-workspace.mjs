import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {snapshot} from '../execution/snapshot.mjs';

// Exclude controller state from workers, not from the existing serial audit.
const controllerRoots=['.git','.ai-agents','work','node_modules'];
const hash=data=>createHash('sha256').update(data).digest('hex');
export const sourceEntries=entries=>new Map([...entries].filter(([rel])=>!controllerRoots.includes(rel.split('/')[0])));
export const sourceSnapshot=root=>snapshot(root,{excludeRoots:controllerRoots});
export const snapshotDigest=entries=>hash(JSON.stringify([...entries.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0)));
export const sameSnapshot=(a,b)=>snapshotDigest(a)===snapshotDigest(b);

export function isolationLauncher(root,config){
  if(config.isolationVerified!==true || typeof config.parallelLauncher!=='string' || !path.isAbsolute(config.parallelLauncher))throw Error('Parallel execution requires a reviewed external isolation launcher and isolationVerified=true');
  const executable=fs.realpathSync(config.parallelLauncher);
  const rel=path.relative(root,executable);
  if(!rel||(!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel)))throw Error('Launcher must be outside the target project');
  const st=fs.statSync(executable);if(!st.isFile()||(st.mode&0o022))throw Error('Launcher must be a trusted non-group/world-writable file');
  if(typeof process.getuid==='function'&&![0,process.getuid()].includes(st.uid))throw Error('Launcher owner is not trusted');
  if(typeof config.parallelLauncherSha256!=='string'||!(/^[a-f0-9]{64}$/.test(config.parallelLauncherSha256))||hash(fs.readFileSync(executable))!==config.parallelLauncherSha256)throw Error('Reviewed launcher SHA-256 required; launcher has changed or is not pinned');
  fs.accessSync(executable,fs.constants.X_OK);
  return executable;
}

// A copy is not a sandbox. The launcher must enforce the actual boundary.
export function prepareWorkspace(root,reservation,base,config){
  const target=path.join(reservation.dir,'checkout');
  fs.mkdirSync(target,{mode:0o700});
  for(const [rel,entry] of base){
    const dest=path.join(target,rel);
    if(entry.kind==='dir'){fs.mkdirSync(dest,{mode:0o700});continue;}
    const source=path.join(root,rel);
    const st=fs.lstatSync(source);
    if(!st.isFile()||st.nlink!==1)throw Error('Source changed during workspace preparation');
    const data=fs.readFileSync(source);
    if(hash(data)!==entry.hash)throw Error('Source changed during workspace preparation');
    fs.writeFileSync(dest,data,{flag:'wx',mode:entry.mode});fs.chmodSync(dest,entry.mode);
  }
  for(const [rel,entry] of [...base].reverse())if(entry.kind==='dir')fs.chmodSync(path.join(target,rel),entry.mode);
  if(!sameSnapshot(sourceSnapshot(target),base))throw Error('Workspace copy differs from base');
  const local=path.join(target,'.ai-agents');fs.mkdirSync(local,{mode:0o700});
  // No credentials, controller database, approvals, or routing config copied.
  fs.writeFileSync(path.join(local,'project.json'),JSON.stringify({mode:'development',production:false,githubShipping:false,maxConcurrentWriters:1,maxRetries:config.maxRetries},null,2)+'\n',{flag:'wx',mode:0o400});
  return {root:target,before:snapshot(target)};
}

// Deliberately minimal environment. The trusted launcher must provision only
// authorized client credentials/configuration inside its isolated environment.
export function launcherEnvironment(){
  return Object.fromEntries(['PATH','LANG','LC_ALL','TZ'].filter(k=>process.env[k]!==undefined).map(k=>[k,process.env[k]]));
}
