import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
const hash=b=>createHash('sha256').update(b).digest('hex');
const allowed=p=>p==='AGENTS.md'||p==='.ai-agents/manifest.json'||p==='.ai-agents/project.json'||/^\.(?:claude|cursor|opencode)\/(?:agents\/aid-[a-z-]+\.md|skills\/aid-[a-z-]+\/SKILL\.md|rules\/aid-core\.(?:md|mdc))$/.test(p);
function file(root,rel){
  if(!allowed(rel)&&rel!=='.ai-agents/install-transaction.json')throw Error('Invalid installer transaction path');
  let p=root;for(const part of rel.split('/')){p=path.join(p,part);try{if(fs.lstatSync(p).isSymbolicLink())throw Error('Symlink refused');}catch(e){if(e.code!=='ENOENT')throw e;}}return p;
}
function current(p){try{const st=fs.lstatSync(p);if(!st.isFile()||st.nlink!==1)throw Error('Unsafe installer file');return {bytes:fs.readFileSync(p),mode:st.mode&0o777};}catch(e){if(e.code==='ENOENT')return null;throw e;}}
function atomic(p,data,mode){fs.mkdirSync(path.dirname(p),{recursive:true});const tmp=path.join(path.dirname(p),'.aid-install-'+randomUUID());try{fs.writeFileSync(tmp,data,{flag:'wx',mode});fs.chmodSync(tmp,mode);fs.renameSync(tmp,p);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}}
const journal=root=>file(root,'.ai-agents/install-transaction.json');
export function assertNoInstallTransaction(root){if(fs.existsSync(journal(root)))throw Error('Interrupted install: review and run install-recover --confirmed-reviewed');}
export function recoverInstall(root,{confirmed=false}={}){
  if(!confirmed)throw Error('Confirm exclusive checkout and review installer journal');root=fs.realpathSync(root);
  const j=journal(root),record=current(j);if(!record)throw Error('No installer transaction');
  const data=JSON.parse(record.bytes.toString('utf8'));if(data.version!==1||!Array.isArray(data.entries)||data.entries.length>2000)throw Error('Invalid installer journal');
  const seen=new Set(),actions=[];
  for(const e of data.entries){if(seen.has(e.rel)||!allowed(e.rel)||!/^[a-f0-9]{64}$/.test(e.after))throw Error('Invalid journal entry');seen.add(e.rel);const p=file(root,e.rel),old=e.before===null?null:Buffer.from(e.before,'base64'),now=current(p),nowHash=now?hash(now.bytes):null,oldHash=old?hash(old):null;
    if(old&&(!Number.isInteger(e.mode)||e.mode<0||e.mode>0o777))throw Error('Invalid backup mode');
    if(nowHash!==oldHash&&nowHash!==e.after)throw Error('User changes conflict with rollback; preserved: '+e.rel);
    if(nowHash!==oldHash)actions.push({p,old,mode:e.mode,after:e.after});
  }
  for(const a of actions.reverse()){const now=current(a.p);if(!now||hash(now.bytes)!==a.after)throw Error('Checkout changed during rollback');if(a.old)atomic(a.p,a.old,a.mode);else fs.unlinkSync(a.p);}
  fs.unlinkSync(j);return {state:'rolled-back',restored:actions.length,note:'Empty directories may remain; user files are preserved.'};
}
export function installTransaction(root,pending){
  assertNoInstallTransaction(root);const entries=pending.map(([dest,data])=>{const rel=path.relative(root,dest).split(path.sep).join('/'),p=file(root,rel),before=current(p);return {rel,before:before?before.bytes.toString('base64'):null,mode:before?.mode??0o644,after:hash(data),data};});
  if(new Set(entries.map(e=>e.rel)).size!==entries.length)throw Error('Duplicate transaction path');
  const j=journal(root);fs.mkdirSync(path.dirname(j),{recursive:true,mode:0o700});fs.writeFileSync(j,JSON.stringify({version:1,entries:entries.map(({data,...e})=>e)}),{flag:'wx',mode:0o600});
  try{
    for(const e of entries){const p=file(root,e.rel),now=current(p);if((now?hash(now.bytes):null)!==(e.before===null?null:hash(Buffer.from(e.before,'base64'))))throw Error('Managed path changed during install');atomic(p,e.data,e.mode);}
    fs.unlinkSync(j);
  }catch(err){try{recoverInstall(root,{confirmed:true});}catch{throw Error('Install interrupted; journal retained. Review before install-recover.');}throw err;}
}
