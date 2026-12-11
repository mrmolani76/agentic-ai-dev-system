import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {validPath} from '../execution/plan.mjs';
import {sourceSnapshot,sameSnapshot,snapshotDigest} from './runtime-workspace.mjs';
const hash=data=>createHash('sha256').update(data).digest('hex');
const exists=p=>{try{return fs.lstatSync(p)}catch(e){if(e.code==='ENOENT')return null;throw e}};

function parentSafe(root,rel){
  let current=root;
  for(const part of rel.split('/').slice(0,-1)){
    current=path.join(current,part);
    const st=exists(current);
    if(!st?.isDirectory()||st.isSymbolicLink())throw Error('Integration requires existing safe parent directories');
  }
}

// Prepare all edits before touching the project. This first runtime supports
// regular-file edits/additions under existing directories; deletions and new
// directories are refused. An interrupted multi-file apply requires review.
export function applyBatch(engine,work,batch,base,workers,journal){
  if(!sameSnapshot(sourceSnapshot(engine.root),base))throw Error('Source changed since batch start');
  const edits=[],seen=new Set();
  for(const worker of workers)for(const rel of worker.diff.changed){
    if(!validPath(rel)||!worker.task.allowedPaths.includes(rel)||seen.has(rel.toLowerCase()))throw Error('Invalid or overlapping integration path');
    seen.add(rel.toLowerCase());parentSafe(engine.root,rel);
    const old=base.get(rel),next=worker.after.get(rel);
    if((old&&old.kind!=='file')||next?.kind!=='file')throw Error('Only regular-file edits/additions are supported');
    if(next.mode&0o6000)throw Error('Unsafe file mode');
    const file=path.join(worker.root,rel),st=fs.lstatSync(file);
    if(!st.isFile()||st.nlink!==1)throw Error('Unsafe worker file');
    const data=fs.readFileSync(file);
    if(hash(data)!==next.hash)throw Error('Worker output changed');
    const dest=path.join(engine.root,rel);
    const prior=exists(dest);
    if(old?(!prior?.isFile()||prior.nlink!==1||hash(fs.readFileSync(dest))!==old.hash||(prior.mode&0o777)!==old.mode):Boolean(prior))throw Error('Integration target changed');
    // Keep a recoverable original outside the worker checkout.
    const backup=old?path.join(worker.reservation.dir,'backup-'+randomUUID()):null;
    if(backup)fs.copyFileSync(dest,backup,fs.constants.COPYFILE_EXCL);
    edits.push({rel,dest,data,old,next,backup,temp:path.join(path.dirname(dest),'.aid-integrate-'+randomUUID())});
  }
  const expected=new Map(base);
  for(const e of edits)expected.set(e.rel,e.next);
  journal.record(work,{batch,kind:'apply-intent',payload:{base:snapshotDigest(base),target:snapshotDigest(expected),files:edits.map(e=>({path:e.rel,old:e.old??null,next:e.next,backup:e.backup,temp:e.temp}))}});
  if(!sameSnapshot(sourceSnapshot(engine.root),base))throw Error('Source changed before apply');
  for(const e of edits){
    parentSafe(engine.root,e.rel);
    const prior=exists(e.dest);
    if(e.old?(!prior?.isFile()||prior.nlink!==1||hash(fs.readFileSync(e.dest))!==e.old.hash||(prior.mode&0o777)!==e.old.mode):Boolean(prior))throw Error('Target changed before apply');
    fs.writeFileSync(e.temp,e.data,{flag:'wx',mode:e.next.mode});fs.chmodSync(e.temp,e.next.mode);
    if(e.old)fs.renameSync(e.temp,e.dest);
    else {fs.linkSync(e.temp,e.dest);fs.unlinkSync(e.temp);}
    journal.record(work,{batch,kind:'file-applied',payload:{path:e.rel,hash:e.next.hash}});
  }
  if(!sameSnapshot(sourceSnapshot(engine.root),expected))throw Error('Integrated snapshot differs from expected');
  journal.record(work,{batch,kind:'apply-complete',payload:{digest:snapshotDigest(expected),paths:edits.map(e=>e.rel)}});
  return {digest:snapshotDigest(expected),paths:edits.map(e=>e.rel)};
}
