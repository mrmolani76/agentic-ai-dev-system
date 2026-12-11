import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {validPath} from '../execution/plan.mjs';
import {sourceSnapshot,sameSnapshot,snapshotDigest,sourceEntries} from './runtime-workspace.mjs';
import {compareSnapshots} from '../execution/snapshot.mjs';
const hash=data=>createHash('sha256').update(data).digest('hex');
const exists=p=>{try{return fs.lstatSync(p)}catch(e){if(e.code==='ENOENT')return null;throw e}};
const parentPaths=rel=>rel.split('/').slice(0,-1).map((_,i,a)=>a.slice(0,i+1).join('/'));
const modeOf=st=>st.mode&0o777;
function parentSafe(root,rel){
  for(const parent of parentPaths(rel)){
    const st=exists(path.join(root,parent));
    if(!st?.isDirectory()||st.isSymbolicLink())throw Error('Integration requires safe parent directories');
  }
}
function matches(file,entry){
  const st=exists(file);
  if(!entry)return !st;
  if(entry.kind==='dir')return !!st?.isDirectory()&&!st.isSymbolicLink()&&modeOf(st)===entry.mode;
  return !!st?.isFile()&&st.nlink===1&&modeOf(st)===entry.mode&&hash(fs.readFileSync(file))===entry.hash;
}
// Exact-file edits and explicitly approved directory deletions. Every removed
// descendant requires its own approved path. No type transitions or recursive rm.
// Retain backups and intent on any interruption; no automatic rollback.
export function applyBatch(engine,work,batch,base,workers,journal){
  if(!sameSnapshot(sourceSnapshot(engine.root),base))throw Error('Source changed since batch start');
  const edits=[],dirs=new Map(),removedDirs=new Map(),seen=new Map();
  const originalNames=new Map();
  for(const rel of base.keys()){
    const key=rel.toLowerCase();
    if(originalNames.has(key)&&originalNames.get(key)!==rel)throw Error('Case-colliding source paths');
    originalNames.set(key,rel);
  }
  const reserve=(rel,kind,worker)=>{
    const key=rel.toLowerCase(),original=originalNames.get(key),previous=seen.get(key);
    if(original!==undefined&&original!==rel)throw Error('Case-colliding integration path');
    if(previous){if(kind==='dir'&&previous.kind==='dir'&&previous.rel===rel&&previous.worker===worker)return;throw Error('Overlapping integration path');}
    for(const [otherKey,other] of seen){
      if(other.worker!==worker&&((kind==='remove-dir'&&otherKey.startsWith(key+'/'))||(other.kind==='remove-dir'&&key.startsWith(otherKey+'/'))))throw Error('Overlapping directory deletion');
    }
    seen.set(key,{rel,kind,worker});
  };
  for(const worker of workers){
    if(worker.diff.violations.length)throw Error('Worker scope violation');
    const needed=new Set();
    const after=sourceEntries(worker.after);
    if(!sameSnapshot(sourceSnapshot(worker.root),after))throw Error('Worker snapshot changed before integration');
    const audited=compareSnapshots(base,after,worker.task.allowedPaths,{allowDirectoryDeletion:worker.task.writer});
    if(audited.violations.length||JSON.stringify(audited.changed)!==JSON.stringify(worker.diff.changed)||JSON.stringify(audited.deletedDirectories??[])!==JSON.stringify(worker.diff.deletedDirectories??[]))throw Error('Worker integration audit mismatch');
    const removed=new Set(audited.deletedDirectories??[]);
    for(const rel of removed){
      if(!validPath(rel)||!worker.task.writer||!worker.task.allowedPaths.includes(rel))throw Error('Invalid directory deletion path');
      const old=base.get(rel);
      if(old?.kind!=='dir'||after.has(rel)||!matches(path.join(engine.root,rel),old)||exists(path.join(worker.root,rel)))throw Error('Directory deletion evidence changed');
      reserve(rel,'remove-dir',worker);removedDirs.set(rel,{rel,old});
    }
    for(const rel of worker.diff.changed){
      if(!validPath(rel)||!worker.task.writer||!worker.task.allowedPaths.includes(rel))throw Error('Invalid integration path');
      reserve(rel,'file',worker);
      const old=base.get(rel),next=worker.after.get(rel);
      if((old&&old.kind!=='file')||(next&&next.kind!=='file')||(!old&&!next))throw Error('Only regular-file operations supported');
      for(const parent of parentPaths(rel)){
        const prior=base.get(parent),after=worker.after.get(parent);
        if(prior){if(prior.kind!=='dir'||!matches(path.join(engine.root,parent),prior)||(!after&&!removed.has(parent)))throw Error('Unsafe existing parent');if(removed.has(parent)&&(!old||next))throw Error('Cannot write beneath deleted directory');continue;}
        if(old||!next||!validPath(parent)||after?.kind!=='dir'||!matches(path.join(worker.root,parent),after)||exists(path.join(engine.root,parent)))throw Error('Invalid new parent directory');
        // Require owner access; reject set-id/sticky and group/world-writable dirs.
        if((after.mode&0o700)!==0o700||(after.mode&0o022))throw Error('Unsafe new directory mode');
        reserve(parent,'dir',worker);needed.add(parent);dirs.set(parent,{rel:parent,next:after});
      }
      const dest=path.join(engine.root,rel),file=path.join(worker.root,rel);
      if(!matches(dest,old)||!matches(file,next))throw Error('Integration target or worker output changed');
      const data=next?fs.readFileSync(file):null;
      if(next&&hash(data)!==next.hash)throw Error('Worker output changed');
      const backup=old?path.join(worker.reservation.dir,'backup-'+randomUUID()):null;
      if(backup){fs.copyFileSync(dest,backup,fs.constants.COPYFILE_EXCL);fs.chmodSync(backup,0o600);if(hash(fs.readFileSync(backup))!==old.hash)throw Error('Backup digest mismatch');}
      edits.push({rel,dest,data,old,next,backup,temp:next?path.join(path.dirname(dest),'.aid-integrate-'+randomUUID()):null});
    }
    // Empty/unrelated new dirs and existing directory changes are not silently dropped.
    for(const [rel,entry] of worker.after){if(rel.split('/')[0]==='.ai-agents')continue;if(entry.kind==='dir'&&!base.has(rel)&&!needed.has(rel))throw Error('Unapproved or empty new directory');}
  }
  const orderedDirs=[...dirs.values()].sort((a,b)=>a.rel.split('/').length-b.rel.split('/').length||a.rel.localeCompare(b.rel));
  const orderedRemoved=[...removedDirs.values()].sort((a,b)=>b.rel.split('/').length-a.rel.split('/').length||a.rel.localeCompare(b.rel));
  const expected=new Map(base);
  for(const d of orderedDirs)expected.set(d.rel,d.next);
  for(const e of edits){if(e.next)expected.set(e.rel,e.next);else expected.delete(e.rel);}
  for(const d of orderedRemoved)expected.delete(d.rel);
  journal.record(work,{batch,kind:'apply-intent',payload:{base:snapshotDigest(base),target:snapshotDigest(expected),directories:orderedDirs.map(d=>({path:d.rel,next:d.next})),removedDirectories:orderedRemoved.map(d=>({path:d.rel,old:d.old})),files:edits.map(e=>({path:e.rel,old:e.old??null,next:e.next??null,backup:e.backup,temp:e.temp}))}});
  if(!sameSnapshot(sourceSnapshot(engine.root),base))throw Error('Source changed before apply');
  for(const d of orderedDirs){
    parentSafe(engine.root,d.rel);const dest=path.join(engine.root,d.rel);
    fs.mkdirSync(dest,{mode:d.next.mode});fs.chmodSync(dest,d.next.mode);
    journal.record(work,{batch,kind:'directory-created',payload:{path:d.rel,mode:d.next.mode}});
  }
  for(const e of edits){
    parentSafe(engine.root,e.rel);
    if(!matches(e.dest,e.old))throw Error('Target changed before apply');
    if(!e.next)fs.unlinkSync(e.dest);
    else{
      fs.writeFileSync(e.temp,e.data,{flag:'wx',mode:e.next.mode});fs.chmodSync(e.temp,e.next.mode);
      if(e.old)fs.renameSync(e.temp,e.dest);
      else {fs.linkSync(e.temp,e.dest);fs.unlinkSync(e.temp);}
    }
    journal.record(work,{batch,kind:'file-applied',payload:{path:e.rel,hash:e.next?.hash??null,operation:e.next?(e.old?'replace':'add'):'delete'}});
  }
  // All approved file removals are backed up and journaled first. Never use
  // recursive rm: an unexpected new child causes rmdir to fail closed.
  for(const d of orderedRemoved){
    parentSafe(engine.root,d.rel);const dest=path.join(engine.root,d.rel);
    if(!matches(dest,d.old))throw Error('Directory changed before removal');
    fs.rmdirSync(dest);
    journal.record(work,{batch,kind:'directory-removed',payload:{path:d.rel,old:d.old}});
  }
  if(!sameSnapshot(sourceSnapshot(engine.root),expected))throw Error('Integrated snapshot differs from expected');
  journal.record(work,{batch,kind:'apply-complete',payload:{digest:snapshotDigest(expected),paths:edits.map(e=>e.rel),directories:orderedDirs.map(d=>d.rel),removedDirectories:orderedRemoved.map(d=>d.rel)}});
  return {digest:snapshotDigest(expected),paths:edits.map(e=>e.rel),removedDirectories:orderedRemoved.map(d=>d.rel)};
}
