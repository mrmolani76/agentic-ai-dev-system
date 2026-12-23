import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
const hash=b=>createHash('sha256').update(b).digest('hex');
const allowed=p=>p==='AGENTS.md'||p==='.ai-agents/manifest.json'||p==='.ai-agents/project.json'||
  /^\.(?:claude|cursor|opencode)\/(?:agents\/aid-(?:[a-z-]+|custom-[a-z][a-z0-9-]{0,39})\.md|skills\/aid-[a-z-]+\/SKILL\.md|rules\/aid-core\.(?:md|mdc))$/.test(p)||
  /^\.codex\/agents\/aid-(?:[a-z-]+|custom-[a-z][a-z0-9-]{0,39})\.toml$/.test(p)||
  /^\.agents\/skills\/aid-[a-z-]+\/SKILL\.md$/.test(p);
export function isManagedInstallerPath(rel){return typeof rel==='string'&&allowed(rel)&&!rel.startsWith('.ai-agents/');}
const MAX_MANAGED_BYTES=4*1024*1024, MAX_JOURNAL_BYTES=64*1024*1024;
function file(root,rel){
  if(!allowed(rel)&&rel!=='.ai-agents/install-transaction.json')throw Error('Invalid installer transaction path');
  let p=root;for(const part of rel.split('/')){p=path.join(p,part);try{if(fs.lstatSync(p).isSymbolicLink())throw Error('Symlink refused');}catch(e){if(e.code!=='ENOENT')throw e;}}return p;
}
function current(p,maxBytes=MAX_MANAGED_BYTES){try{const st=fs.lstatSync(p);if(!st.isFile()||st.nlink!==1||st.size>maxBytes)throw Error('Unsafe installer file or size limit exceeded');return {bytes:fs.readFileSync(p),mode:st.mode&0o777};}catch(e){if(e.code==='ENOENT')return null;throw e;}}
function syncDir(dir){if(process.platform==='win32')return;const fd=fs.openSync(dir,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function durableDir(dir){if(fs.existsSync(dir))return;durableDir(path.dirname(dir));fs.mkdirSync(dir);syncDir(path.dirname(dir));}
function durableTemp(p,data,mode){const tmp=path.join(path.dirname(p),'.aid-install-'+randomUUID());const fd=fs.openSync(tmp,'wx',mode);try{fs.writeFileSync(fd,data);fs.fchmodSync(fd,mode);fs.fsyncSync(fd);}catch(error){fs.closeSync(fd);fs.unlinkSync(tmp);throw error;}fs.closeSync(fd);return tmp;}
function atomic(p,data,mode){durableDir(path.dirname(p));const tmp=durableTemp(p,data,mode);try{fs.renameSync(tmp,p);syncDir(path.dirname(p));}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}}
function publishJournal(j,data){const tmp=durableTemp(j,data,0o600);try{fs.linkSync(tmp,j);fs.unlinkSync(tmp);syncDir(path.dirname(j));}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}}
function durableUnlink(p){fs.unlinkSync(p);syncDir(path.dirname(p));}
const journal=root=>file(root,'.ai-agents/install-transaction.json');
export function assertNoInstallTransaction(root){if(fs.existsSync(journal(root)))throw Error('Interrupted install: review and run install-recover --confirmed-reviewed');}
export function recoverInstall(root,{confirmed=false}={}){
  if(!confirmed)throw Error('Confirm exclusive checkout and review installer journal');root=fs.realpathSync(root);
  const j=journal(root),record=current(j,MAX_JOURNAL_BYTES);if(!record)throw Error('No installer transaction');
  let data;try{data=JSON.parse(record.bytes.toString('utf8'));}catch{throw Error('Invalid installer journal');}
  if(!data||![1,2].includes(data.version)||!Array.isArray(data.entries)||!data.entries.length||data.entries.length>2000)throw Error('Invalid installer journal');
  const seen=new Set(),actions=[];
  for(const e of data.entries){
    if(!e||typeof e.rel!=='string'||seen.has(e.rel)||!allowed(e.rel)||typeof e.after!=='string'||!/^[a-f0-9]{64}$/.test(e.after)||!Number.isInteger(e.mode)||e.mode<0||e.mode>0o777||!(e.before===null||typeof e.before==='string'))throw Error('Invalid journal entry');
    seen.add(e.rel);
    const old=e.before===null?null:Buffer.from(e.before,'base64');
    if(old&&(old.length>MAX_MANAGED_BYTES||old.toString('base64')!==e.before))throw Error('Invalid backup encoding or size');
    const oldHash=old?hash(old):null;
    if(data.version===2&&e.beforeHash!==oldHash)throw Error('Backup checksum mismatch');
    const p=file(root,e.rel),now=current(p),nowHash=now?hash(now.bytes):null;
    if(nowHash!==oldHash&&nowHash!==e.after)throw Error('User changes conflict with rollback; preserved: '+e.rel);
    // Windows chmod only approximates POSIX modes; do not claim exact mode recovery there.
    if(now&&process.platform!=='win32'&&now.mode!==e.mode)throw Error('User mode changes conflict with rollback; preserved: '+e.rel);
    if(nowHash!==oldHash)actions.push({rel:e.rel,old,mode:e.mode,after:e.after});
  }
  for(const a of actions.reverse()){
    const p=file(root,a.rel),now=current(p);
    if(!now||hash(now.bytes)!==a.after||(process.platform!=='win32'&&now.mode!==a.mode))throw Error('Checkout changed during rollback');
    if(a.old)atomic(p,a.old,a.mode);else durableUnlink(p);
  }
  durableUnlink(j);return {state:'rolled-back',restored:actions.length,note:'Empty directories may remain; user files are preserved.'};
}
export function installTransaction(root,pending,{preview=false}={}){
  assertNoInstallTransaction(root);
  if(!Array.isArray(pending)||!pending.length||pending.length>2000)throw Error('Invalid installer transaction size');
  const entries=pending.map(([dest,data])=>{if(!Buffer.isBuffer(data)||data.length>MAX_MANAGED_BYTES)throw Error('Invalid installer payload or size');const rel=path.relative(root,dest).split(path.sep).join('/'),p=file(root,rel),before=current(p);return {rel,before:before?before.bytes.toString('base64'):null,mode:before?.mode??0o644,beforeHash:before?hash(before.bytes):null,after:hash(data),data};});
  if(new Set(entries.map(e=>e.rel)).size!==entries.length)throw Error('Duplicate transaction path');
  const record=JSON.stringify({version:2,entries:entries.map(({data,...e})=>e)});
  if(Buffer.byteLength(record)>MAX_JOURNAL_BYTES)throw Error('Installer journal size limit exceeded');
  if(preview)return entries.map(({rel,beforeHash,after})=>({path:rel,operation:beforeHash===null?'create':beforeHash===after?'unchanged':'update',beforeSha256:beforeHash,afterSha256:after}));
  const j=journal(root);if(!fs.existsSync(path.dirname(j))){fs.mkdirSync(path.dirname(j),{mode:0o700});syncDir(root);}publishJournal(j,record);
  try{
    for(const e of entries){const p=file(root,e.rel),now=current(p);if((now?hash(now.bytes):null)!==e.beforeHash||(now&&process.platform!=='win32'&&now.mode!==e.mode))throw Error('Managed path changed during install');atomic(p,e.data,e.mode);}
    durableUnlink(j);
  }catch(err){try{recoverInstall(root,{confirmed:true});}catch{throw Error('Install interrupted; journal retained. Review before install-recover.');}throw err;}
}
