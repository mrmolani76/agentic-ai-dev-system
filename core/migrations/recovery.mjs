import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {assertRestoreReady, quarantineRestoredWork} from './restore-policy.mjs';

const MAX=256*1024*1024;
const idPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
function regular(file){const st=fs.lstatSync(file);if(!st.isFile()||st.nlink!==1||st.size>MAX)throw Error('Unsafe or oversized recovery file');return st;}
function privateDir(dir,create=false){
  if(create){try{fs.mkdirSync(dir,{mode:0o700});}catch(e){if(e.code!=='EEXIST')throw e;}}
  const st=fs.lstatSync(dir);if(!st.isDirectory()||st.isSymbolicLink()||(process.platform!=='win32'&&((st.mode&0o077)!==0||(process.getuid&&st.uid!==process.getuid()))))throw Error('Recovery directory must be operator-owned and private');
}
function state(root){root=fs.realpathSync(root);const dir=path.join(root,'.ai-agents');const st=fs.lstatSync(dir);if(!st.isDirectory()||st.isSymbolicLink())throw Error('Unsafe state directory');return dir;}
function digest(file){const st=regular(file),h=createHash('sha256'),fd=fs.openSync(file,'r');try{const chunk=Buffer.alloc(1024*1024);let n;while((n=fs.readSync(fd,chunk,0,chunk.length,null)))h.update(chunk.subarray(0,n));}finally{fs.closeSync(fd);}return {sha256:h.digest('hex'),bytes:st.size};}
function syncFile(file){const fd=fs.openSync(file,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function syncDir(dir){if(process.platform!=='win32')syncFile(dir);}
function verify(file){regular(file);const db=new DatabaseSync(file,{readOnly:true});try{const rows=db.prepare('PRAGMA integrity_check').all();if(rows.length!==1||Object.values(rows[0])[0]!=='ok')throw Error('SQLite integrity check failed');if(db.prepare('PRAGMA foreign_key_check').all().length)throw Error('SQLite foreign key check failed');const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name);if(!['works','tasks','events'].every(t=>tables.includes(t)))throw Error('Not a workflow database');return {integrity:'ok',foreignKeys:'ok'};}finally{db.close();}}
function writePrivate(file,data){fs.writeFileSync(file,data,{flag:'wx',mode:0o600});syncFile(file);}
function sidecars(file){for(const suffix of ['-wal','-shm','-journal']){try{regular(file+suffix);}catch(e){if(e.code!=='ENOENT')throw e;}}}
function same(a,b){return a.sha256===b.sha256&&a.bytes===b.bytes;}
const markerName='database-restore-pending.json';
function absent(file){try{fs.lstatSync(file);throw Error('Unexpected file: '+path.basename(file));}catch(e){if(e.code!=='ENOENT')throw e;}}
function noSidecars(file){for(const suffix of ['-wal','-shm','-journal'])absent(file+suffix);}
function readBackup(storage,id){
  privateDir(storage);const folder=path.join(storage,id);privateDir(folder);
  const mf=path.join(folder,'manifest.json'),file=path.join(folder,'snapshot.sqlite');regular(mf);
  const manifest=JSON.parse(fs.readFileSync(mf,'utf8'));
  if(manifest.format!==1||manifest.id!==id||manifest.source!=='workflow.sqlite'||!same(manifest,digest(file)))throw Error('Backup identity or checksum mismatch');
  noSidecars(file);verify(file);noSidecars(file);return {file,manifest};
}
function restore(dir,storage,source,id){
  if(process.platform!=='linux')throw Error('Guarded replacement requires Linux and an exclusive local filesystem');
  const marker=path.join(dir,markerName);absent(marker);regular(source);noSidecars(source);verify(source);noSidecars(source);
  const {file,manifest}=readBackup(storage,id),original=digest(source);
  const live=new DatabaseSync(source,{readOnly:true});try{
    const backup=new DatabaseSync(file,{readOnly:true});try{assertRestoreReady(live,backup);}finally{backup.close();}
  }finally{live.close();}
  noSidecars(source);noSidecars(file);
  const restoreId=randomUUID(),folder=path.join(storage,'restore-'+restoreId);privateDir(folder,true);
  const archived=path.join(folder,'original.sqlite'),candidate=path.join(folder,'replacement.sqlite');
  for(const [from,to] of [[source,archived],[file,candidate]]){fs.copyFileSync(from,to,fs.constants.COPYFILE_EXCL);fs.chmodSync(to,0o600);syncFile(to);}
  if(!same(original,digest(archived))||!same(original,digest(source))||!same(manifest,digest(candidate)))throw Error('Database bytes changed during preparation');
  const staged=new DatabaseSync(candidate);try{staged.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;');quarantineRestoredWork(staged,restoreId);}finally{staged.close();}
  noSidecars(candidate);verify(candidate);noSidecars(candidate);syncFile(candidate);
  const replacement=digest(candidate);if(fs.statSync(candidate).dev!==fs.statSync(dir).dev)throw Error('Atomic replacement requires same filesystem');
  const record={format:1,restoreId,backupId:id,original,replacement,createdAt:new Date().toISOString()};
  writePrivate(path.join(folder,'restore.json'),JSON.stringify(record)+'\n');syncDir(folder);syncDir(storage);
  // Journal outside SQLite blocks all new WorkflowEngine instances until explicit review.
  writePrivate(marker,JSON.stringify(record)+'\n');syncDir(dir);
  noSidecars(source);if(!same(original,digest(source))||!same(replacement,digest(candidate)))throw Error('Database changed after recovery journal; review pending restore');
  fs.renameSync(candidate,source);syncDir(dir);syncDir(folder);
  if(!same(replacement,digest(source)))throw Error('Replacement verification failed; recovery marker retained');
  return {restoreId,state:'restore-review-required',liveDatabaseChanged:true,archived,marker,note:'All restored works cancelled; approvals revoked, queued notifications suppressed. Verify external outcomes before unlocking.'};
}
function reviewRestore(dir,storage,source,id){
  if(process.platform!=='linux')throw Error('Linux recovery review required');
  privateDir(storage);const marker=path.join(dir,markerName),folder=path.join(storage,'restore-'+id);privateDir(folder);
  const recordFile=path.join(folder,'restore.json');regular(marker);regular(recordFile);
  const raw=fs.readFileSync(marker,'utf8');if(raw!==fs.readFileSync(recordFile,'utf8'))throw Error('Restore journal mismatch');
  const record=JSON.parse(raw);if(record.format!==1||record.restoreId!==id||!idPattern.test(record.backupId))throw Error('Restore identity mismatch');
  const archived=path.join(folder,'original.sqlite');noSidecars(archived);if(!same(record.original,digest(archived)))throw Error('Original archive checksum mismatch');
  noSidecars(source);verify(source);noSidecars(source);const current=digest(source);
  const outcome=same(record.replacement,current)?'restored-reviewed':same(record.original,current)?'original-retained':null;
  if(!outcome)throw Error('Live database differs from both journaled versions; manual recovery required');
  // Never retry replacement here. The durable audit record remains even if replacement was interrupted.
  const review=path.join(folder,'review.json');const result={restoreId:id,state:outcome,sha256:current.sha256};
  try{writePrivate(review,JSON.stringify(result)+'\n');}catch(e){if(e.code!=='EEXIST')throw e;regular(review);if(fs.readFileSync(review,'utf8')!==JSON.stringify(result)+'\n')throw Error('Conflicting review record');}
  syncDir(folder);fs.unlinkSync(marker);syncDir(dir);return result;
}
export function databaseRecoveryCLI(root,args){
  const dir=state(root),storage=path.join(dir,'recovery'),source=path.join(dir,'workflow.sqlite');
  if(args[0]==='review-restore'&&args.length===3&&idPattern.test(args[1])&&args[2]==='--confirmed-exclusive-and-external-reviewed')return reviewRestore(dir,storage,source,args[1]);
  absent(path.join(dir,markerName));
  if(args[0]==='restore'&&args.length===3&&idPattern.test(args[1])&&args[2]==='--confirmed-exclusive-and-external-reviewed')return restore(dir,storage,source,args[1]);
  if(args[0]==='backup'&&args.length===2&&args[1]==='--confirmed-exclusive'){
    regular(source);sidecars(source);privateDir(storage,true);const id=randomUUID(),folder=path.join(storage,id);privateDir(folder,true);
    const file=path.join(folder,'snapshot.sqlite');writePrivate(file,'');
    // VACUUM INTO reads a consistent SQLite snapshot, including committed WAL data.
    // Do not open WorkflowEngine here: that would migrate the source before the backup.
    const db=new DatabaseSync(source);try{db.exec('PRAGMA busy_timeout=5000');db.prepare('VACUUM INTO ?').run(file);}finally{db.close();}
    fs.chmodSync(file,0o600);syncFile(file);const integrity=verify(file);const manifest={format:1,id,source:'workflow.sqlite',createdAt:new Date().toISOString(),...digest(file),...integrity};
    writePrivate(path.join(folder,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');syncDir(folder);syncDir(storage);
    return {...manifest,state:'backup-created',path:file,note:'Contains private workflow state. Keep outside source control.'};
  }
  if(args[0]==='stage'&&args.length===3&&idPattern.test(args[1])&&args[2]==='--confirmed-reviewed'){
    privateDir(storage);const id=args[1],folder=path.join(storage,id);privateDir(folder);
    const mf=path.join(folder,'manifest.json'),file=path.join(folder,'snapshot.sqlite');regular(mf);const manifest=JSON.parse(fs.readFileSync(mf,'utf8'));
    if(manifest.format!==1||manifest.id!==id||manifest.source!=='workflow.sqlite'||!same(manifest,digest(file)))throw Error('Backup identity or checksum mismatch');verify(file);
    const staged=path.join(folder,'restore-'+randomUUID()+'.sqlite');fs.copyFileSync(file,staged,fs.constants.COPYFILE_EXCL);fs.chmodSync(staged,0o600);syncFile(staged);
    if(!same(manifest,digest(staged)))throw Error('Staged copy checksum mismatch');verify(staged);syncDir(folder);
    return {id,state:'restore-staged',path:staged,sha256:manifest.sha256,liveDatabaseChanged:false,note:'No automatic restore. Review outstanding Git/email actions, stop every process, preserve current DB and sidecars, and reconcile external state before an operator-controlled replacement.'};
  }
  throw Error('work database-recovery backup --confirmed-exclusive | stage BACKUP-ID --confirmed-reviewed | restore BACKUP-ID --confirmed-exclusive-and-external-reviewed | review-restore RESTORE-ID --confirmed-exclusive-and-external-reviewed');
}
