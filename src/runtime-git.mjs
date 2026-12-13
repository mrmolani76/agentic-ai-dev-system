import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

// Read-only checks. Never rewrite .gitignore, Git config, the index or the
// shared info/exclude file. A real project checkout must already ignore state.
export function assertRuntimeStateLocal(dir){
  const root=fs.realpathSync(dir);
  let checkout=null;
  for(let current=root;;current=path.dirname(current)){
    try{
      const marker=fs.lstatSync(path.join(current,'.git'));
      if(marker.isSymbolicLink()||!(marker.isDirectory()||marker.isFile()))throw Error('Unsafe Git marker; review project checkout');
      checkout=current;break;
    }catch(e){if(e.code!=='ENOENT')throw e;}
    if(path.dirname(current)===current)break;
  }
  if(!checkout)return {state:'not-a-git-checkout'};
  if(checkout!==root)throw Error('Run installer from the Git checkout root; review nested project separately');
  // Ignore inherited Git directory/index/config overrides, so the checks
  // cannot accidentally inspect a different checkout or a substitute index.
  const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^GIT_/i.test(key)));
  const git=(args)=>{
    const r=spawnSync('git',['--no-optional-locks','-C',root,...args],{env,shell:false,encoding:'utf8',timeout:10000,maxBuffer:1024*1024,windowsHide:true});
    if(r.error||r.signal||r.status===null)throw Error('Git runtime-state check blocked; verify Git and checkout access');
    return r;
  };
  const top=git(['rev-parse','--show-toplevel']);
  if(top.status!==0||fs.realpathSync(top.stdout.trim())!==root)throw Error('Git runtime-state check blocked; verify checkout root');
  const tracked=git(['ls-files','-z','--',':(icase,literal).ai-agents']);
  if(tracked.status!==0)throw Error('Git runtime-state tracking check blocked');
  if(tracked.stdout.length)throw Error('Runtime state is already Git-tracked; review index and history manually before installing');
  const ignored=git(['check-ignore','--no-index','-q','--','.ai-agents/']);
  if(ignored.status===1)throw Error('Runtime state is not Git-ignored; add /.ai-agents/ to a reviewed ignore file or local exclude before installing');
  if(ignored.status!==0)throw Error('Git runtime-state ignore check blocked');
  return {state:'ignored-and-untracked'};
}
