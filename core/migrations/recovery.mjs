import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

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
export function databaseRecoveryCLI(root,args){
  const dir=state(root),storage=path.join(dir,'recovery'),source=path.join(dir,'workflow.sqlite');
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
  throw Error('work database-recovery backup --confirmed-exclusive | stage BACKUP-ID --confirmed-reviewed');
}
