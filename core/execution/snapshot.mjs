import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
// A bounded after-the-fact audit, not a sandbox. No excluded directory or symlink.
export function snapshot(root,{maxEntries=25000,maxBytes=256*1024*1024,excludeRoots=[]}={}) {
  const entries=new Map();let bytes=0;
  function walk(dir,rel=''){
    for(const name of fs.readdirSync(dir).sort()){
      if(!rel&&excludeRoots.includes(name))continue;
      const p=path.join(dir,name),r=rel?`${rel}/${name}`:name,s=fs.lstatSync(p);
      if(/^(?:\.env(?:\..*)?|\.npmrc|\.netrc|\.ssh|\.aws|credentials(?:\.json)?|secrets(?:\.json)?)$/i.test(name)||/\.(?:pem|key|p12|pfx)$/i.test(name))throw Error('Potential credential file or directory refused: '+r);
      if(entries.size>=maxEntries)throw Error('Snapshot entry limit exceeded');
      if(s.isSymbolicLink()||(!s.isDirectory()&&!s.isFile())||(s.isFile()&&s.nlink!==1))throw Error('Unsupported file in isolated checkout: '+r);
      if(s.isDirectory()){entries.set(r,{kind:'dir',mode:s.mode&0o777});walk(p,r);}
      else {bytes+=s.size;if(bytes>maxBytes)throw Error('Snapshot byte limit exceeded');const data=fs.readFileSync(p);if(data.length!==s.size)throw Error('File changed during snapshot');entries.set(r,{kind:'file',mode:s.mode&0o777,hash:createHash('sha256').update(data).digest('hex')});}
    }
  }
  walk(root);return entries;
}
export function compareSnapshots(before,after,allowedPaths,{allowDirectoryDeletion=false}={}){
  const changed=[],violations=[],deletedDirectories=[];
  const approved=new Set(allowedPaths);
  for(const p of new Set([...before.keys(),...after.keys()])){
    const a=before.get(p),b=after.get(p);if(JSON.stringify(a)===JSON.stringify(b))continue;
    if(a?.kind==='dir'||b?.kind==='dir'){
      if(!a&&b?.kind==='dir'&&allowedPaths.some(x=>x.startsWith(p+'/')))continue;
      // No prefix/wildcard permission: the directory and every original
      // descendant must be individually approved and absent after the run.
      if(allowDirectoryDeletion&&a?.kind==='dir'&&!b&&approved.has(p)&&
        [...before.keys()].every(x=>!x.startsWith(p+'/')||(approved.has(x)&&!after.has(x)))){
        deletedDirectories.push(p);continue;
      }
      violations.push(p);continue;
    }
    changed.push(p);if(!allowedPaths.includes(p))violations.push(p);
  }
  return {changed:changed.sort(),violations:violations.sort(),...(allowDirectoryDeletion?{deletedDirectories:deletedDirectories.sort()}: {})};
}
