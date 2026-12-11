import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {WorkflowEngine} from '../workflow/engine.mjs';
import {releaseCLI} from './cli.mjs';
import {git} from '../delivery/git.mjs';
import {remoteURL,remoteHead} from '../delivery/preflight.mjs';
import {digestJSON} from '../verification/gates.mjs';
import {ApprovalRequests} from '../approvals/requests.mjs';
import {ApprovalConsume} from '../approvals/consume.mjs';
import {acquireGuard,releaseGuard} from '../security/guard.mjs';
import {packageIdentity,reviewedArtifact} from './publication-artifact.mjs';
import {githubRelease,npmVersion,npmExecutable,publishNpm} from './publication-transport.mjs';
const operations=new Set(['release-object','package-publish']);
const tagPattern=/^v\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/;
const oid=s=>typeof s==='string'&&/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(s);
const now=()=>new Date().toISOString();
const row=(e,id)=>e.db.prepare('SELECT * FROM delivery_intents WHERE id=?').get(id);
function assertShipping(config,operation){
  if(config.githubShipping!==true||config[operation==='release-object'?'releaseObjectShipping':'packageShipping']!==true)throw Error('Remote publication disabled; explicit operation opt-in required');
}
function confirmedTag(e,config,publishedId){
  const p=row(e,publishedId),d=p&&JSON.parse(p.detail);
  if(p?.status!=='tag-published'||d?.operation!=='release-publish'||!tagPattern.test(d.tag)||!oid(d.tagObject)||!oid(d.head)||p.expected_head!==d.head)throw Error('Confirmed published signed-tag intent required');
  const s=row(e,d.signedId),sd=s&&JSON.parse(s.detail);
  if(s?.status!=='signed-local'||s.work!==p.work||s.expected_head!==d.head||sd?.operation!=='release-tag'||sd.tag!==d.tag||s.diff_digest!==d.releaseScope)throw Error('Signed release linkage invalid');
  const recorded=e.db.prepare("SELECT detail FROM delivery_attempts WHERE intent=? AND outcome='tag-published' ORDER BY rowid DESC LIMIT 1").get(publishedId),detail=recorded&&JSON.parse(recorded.detail);
  if(!detail||detail.tag!==d.tag||detail.tagObject!==d.tagObject||detail.head!==d.head)throw Error('Missing recorded tag confirmation');
  const fresh=releaseCLI(e.root,config,['plan',p.work]);
  // Reconstruct the existing signed candidate's exact field order, with its tag.
  const signedScope={operation:'release-tag',work:p.work,tag:d.tag,frameworkVersion:fresh.frameworkVersion,head:fresh.head,branch:fresh.branch,sourceDigest:fresh.sourceDigest,evidenceDigest:fresh.evidenceDigest,deliveryId:fresh.deliveryId,requiredChecks:fresh.requiredChecks,remoteChecks:fresh.remoteChecks,ciSnapshot:fresh.ciSnapshot};
  if(!fresh.eligibleForOperatorReview||digestJSON(signedScope)!==s.diff_digest||fresh.head!==d.head||fresh.sourceDigest!==d.sourceDigest||fresh.evidenceDigest!==d.evidenceDigest)throw Error('Release verification or CI has changed; publication blocked');
  const url=remoteURL(e.root,config),ref='refs/tags/'+d.tag;
  if(url!==d.url||git(e.root,['rev-parse','--verify',ref+'^{tag}']).trim()!==d.tagObject||git(e.root,['rev-parse','--verify',ref+'^{commit}']).trim()!==d.head)throw Error('Tag or repository identity changed');
  git(e.root,['tag','-v',d.tag]);
  if(remoteHead(e.root,url)!==d.head||git(e.root,['ls-remote','--refs',url,ref],{remote:true}).trim()!==d.tagObject+'\t'+ref)throw Error('Exact remote main and signed tag not confirmed');
  return {publishedId,work:p.work,tag:d.tag,tagObject:d.tagObject,head:d.head,repository:config.githubRepository,sourceDigest:fresh.sourceDigest,evidenceDigest:fresh.evidenceDigest,releaseScope:s.diff_digest};
}
function notesFile(file){
  const st=fs.lstatSync(file);if(!st.isFile()||st.nlink!==1||st.size>16000)throw Error('Review an ordinary release notes file (16 KB max)');
  const bytes=fs.readFileSync(file),notes=bytes.toString('utf8');if(!Buffer.from(notes).equals(bytes)||!notes.trim()||/[\x00-\x08\x0b-\x1f\x7f]/.test(notes))throw Error('Use nonempty UTF-8 release notes with LF line endings');return notes;
}
function specFor(e,config,operation,publishedId,options){
  assertShipping(config,operation);const base=confirmedTag(e,config,publishedId);let spec,bytes=null;
  if(operation==='release-object'){
    if(typeof options.title!=='string'||!options.title.trim()||options.title.length>120||/[\x00-\x1f\x7f]/.test(options.title)||typeof options.notes!=='string'||!options.notes.trim()||Buffer.byteLength(options.notes)>16000||/[\x00-\x08\x0b-\x1f\x7f]/.test(options.notes))throw Error('Explicit reviewed release title and notes required');
    spec={operation,...base,title:options.title,notes:options.notes,prerelease:base.tag.includes('-')};
  }else{
    // The current private:true package is deliberately not changed by this feature.
    const manifest=JSON.parse(git(e.root,['show',base.head+':package.json']));const identity=packageIdentity(manifest,base.tag);
    const a=reviewedArtifact(e.root,options.artifact,base.head,base.tag),npm=npmExecutable(e.root,config);
    if(a.spec.name!==identity.name||a.spec.version!==identity.version)throw Error('Artifact package identity differs from signed manifest');
    spec={operation,...base,...a.spec,npmPath:npm.path,npmDigest:npm.digest};bytes=a.bytes;
  }
  return {spec:{...spec,scopeDigest:digestJSON(spec)},bytes};
}
async function ensureAbsent(spec){
  const found=spec.operation==='release-object'?await githubRelease(spec):await npmVersion(spec);
  if(found!==null)throw Error('Publication already exists; no overwrite or reuse');
}
export async function publicationCLI(root,config,args){
  const [cmd,id,...rest]=args;const e=new WorkflowEngine(root);try{
    if(cmd==='plan'&&id&&rest.length===0){
      const base=confirmedTag(e,config,id);let packageBlockers=[];let identity=null;try{identity=packageIdentity(JSON.parse(git(root,['show',base.head+':package.json'])),base.tag);}catch(err){packageBlockers=[err.message];}
      return {...base,releaseObjectEnabled:config.githubShipping===true&&config.releaseObjectShipping===true,packageEnabled:config.githubShipping===true&&config.packageShipping===true,packageIdentity:identity,packageBlockers,note:'Read-only plan; separate operation approval required. No publication.'};
    }
    if(['prepare-release','prepare-package'].includes(cmd)&&id){
      const operation=cmd==='prepare-release'?'release-object':'package-publish',p=row(e,id);if(!p)throw Error('Unknown published tag intent');
      let options;
      if(operation==='release-object'&&rest.length===4&&rest[0]==='--title'&&rest[2]==='--notes')options={title:rest[1],notes:notesFile(rest[3])};
      else if(operation==='package-publish'&&rest.length===2&&rest[0]==='--artifact')options={artifact:rest[1]};else throw Error('Explicit publication arguments required');
      const guard=acquireGuard(e,'prepare-'+operation,p.work);try{
        const {spec}=specFor(e,config,operation,id,options);await ensureAbsent(spec);const key=randomUUID();
        e.tx(()=>{e.db.prepare('INSERT INTO delivery_intents VALUES(?,?,?,?,?,?,?,?)').run(key,spec.work,'main',spec.head,spec.scopeDigest,'proposed',now(),JSON.stringify(spec));e.event(spec.work,null,'publication-prepared',{id:key,operation,tag:spec.tag,scopeDigest:spec.scopeDigest});});
        return {id:key,status:'proposed',...spec};
      }finally{releaseGuard(e,guard);}
    }
    const i=id&&row(e,id),d=i&&JSON.parse(i.detail);if(!i||!operations.has(d.operation))throw Error('Unknown publication intent');
    if(cmd==='request'&&rest.length===0){assertShipping(config,d.operation);return new ApprovalRequests(e).request(i.work,{operation:d.operation,scopeDigest:i.diff_digest,head:i.expected_head,evidenceDigest:d.evidenceDigest,detail:{intentId:id}});}
    if(cmd==='execute'&&rest.length===2&&rest[0]==='--approval'){
      const guard=acquireGuard(e,d.operation,i.work);let uncertain=false,attempt=null,consumed=null;
      try{
        if(row(e,id)?.status!=='proposed')throw Error('Publication intent no longer proposed');
        const {spec,bytes}=specFor(e,config,d.operation,d.publishedId,d);if(spec.scopeDigest!==i.diff_digest||d.scopeDigest!==i.diff_digest)throw Error('Publication inputs changed');await ensureAbsent(spec);
        consumed=new ApprovalConsume(e,config).consume(rest[1],d.operation,{intentId:id,work:i.work,scopeDigest:i.diff_digest,head:i.expected_head,evidenceDigest:d.evidenceDigest});
        attempt=randomUUID();e.tx(()=>{e.db.prepare('INSERT INTO delivery_attempts VALUES(?,?,?,?,?,?)').run(attempt,id,rest[1],now(),'running','{}');e.db.prepare("UPDATE delivery_intents SET status='executing' WHERE id=?").run(id);});
        uncertain=true;
        const result=d.operation==='release-object'?await githubRelease(spec,{create:true}):await publishNpm(spec,bytes,config,root);
        confirmedTag(e,config,d.publishedId); // require unchanged release evidence after the external write
        const status=d.operation==='release-object'?'release-created':'package-published';
        e.tx(()=>{e.db.prepare('UPDATE delivery_intents SET status=? WHERE id=?').run(status,id);e.db.prepare('UPDATE delivery_attempts SET outcome=?,detail=? WHERE id=?').run(status,JSON.stringify(result),attempt);e.db.prepare('UPDATE approval_consumptions SET outcome=? WHERE id=?').run(status,consumed.consumptionId);e.event(i.work,null,status,{id,...result});});
        uncertain=false;return {id,status,...result};
      }catch(err){
        if(!uncertain)throw err;
        e.tx(()=>{e.db.prepare("UPDATE delivery_intents SET status='uncertain' WHERE id=?").run(id);e.db.prepare("UPDATE delivery_attempts SET outcome='uncertain' WHERE id=?").run(attempt);e.db.prepare("UPDATE approval_consumptions SET outcome='uncertain' WHERE id=?").run(consumed.consumptionId);e.event(i.work,null,'publication-uncertain',{id,operation:d.operation});});
        return {id,status:'uncertain',guard,reason:'Inspect remote release or package and retained state. No automatic retry, deletion, overwrite or unpublish.'};
      }finally{if(!uncertain)releaseGuard(e,guard);}
    }
    throw Error('publication plan PUBLISHED-TAG-INTENT | prepare-release PUBLISHED-TAG-INTENT --title TITLE --notes FILE | prepare-package PUBLISHED-TAG-INTENT --artifact ABSOLUTE.tgz | request INTENT | execute INTENT --approval ID');
  }finally{e.close();}
}
