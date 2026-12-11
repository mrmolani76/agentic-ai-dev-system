import {randomUUID} from 'node:crypto';
import {WorkflowEngine} from '../workflow/engine.mjs';
import {evaluateGates,digestJSON} from '../verification/gates.mjs';
import {git} from '../delivery/git.mjs';
import {gitPreflight,remoteHead,remoteURL} from '../delivery/preflight.mjs';
import {ApprovalRequests} from '../approvals/requests.mjs';
import {ApprovalConsume} from '../approvals/consume.mjs';
import {acquireGuard,releaseGuard} from '../security/guard.mjs';
import {version} from '../../src/install.mjs';
const tagPattern=/^v[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?$/;
const oid=s=>typeof s==='string'&&/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(s);
function requiredCI(config){
  const list=config.releaseRequiredChecks;
  if(!Array.isArray(list)||!list.length||list.length>100||list.some(x=>!x||!Number.isSafeInteger(x.appId)||x.appId<=0||typeof x.name!=='string'||!x.name.trim()||x.name.length>200||/[\x00-\x1f\x7f]/.test(x.name)))return null;
  const keys=list.map(x=>JSON.stringify([x.appId,x.name]));
  if(new Set(keys).size!==keys.length)return null;
  return keys.sort();
}
function candidate(e,work,config,tag=null){
  const verification=evaluateGates(e,work);const head=git(e.root,['rev-parse','HEAD']).trim(),branch=git(e.root,['symbolic-ref','--short','HEAD']).trim();
  const dirty=Boolean(git(e.root,['status','--porcelain','--untracked-files=normal']).trim());
  const delivery=e.db.prepare("SELECT id,status,expected_head,detail FROM delivery_intents WHERE work=? AND status='remote-verified' ORDER BY created_at DESC LIMIT 1").get(work)??null;
  const blockers=[...verification.blockers,...(branch==='main'?[]:['Not on main']),...(dirty?['Checkout not clean']:[]),...(delivery?.expected_head===head?[]:['Exact HEAD not remote-verified'])];
  const checks=delivery?e.db.prepare('SELECT name,status,commit_sha,detail FROM remote_checks WHERE intent=? ORDER BY rowid DESC').all(delivery.id):[];
  const latestSnapshot=checks.length?JSON.parse(checks[0].detail).snapshot:null;
  const latest=new Map();
  for(const c of checks){const detail=JSON.parse(c.detail);if(!latestSnapshot||c.commit_sha!==head||detail.snapshot!==latestSnapshot)continue;
    const key=JSON.stringify([detail.appId??null,detail.checkName??c.name]);
    if(latest.has(key)){latest.set(key,'ambiguous');continue;}latest.set(key,c.status);
  }
  const requiredKeys=requiredCI(config);
  if(!requiredKeys)blockers.push('Configure explicit releaseRequiredChecks with unique appId and name');
  else for(const key of requiredKeys)if(latest.get(key)!=='passed')blockers.push('Required remote check missing, ambiguous or not passed: '+key);
  if(!latest.size||[...latest.values()].some(s=>s!=='passed'))blockers.push('No all-passing remote CI evidence for exact HEAD');
  const required=verification.runs.filter(r=>r.outcome==='passed');
  if(!required.length)blockers.push('Independent evidence required');
  if(tag!==null&&!tagPattern.test(tag))throw Error('Explicit semver tag required, e.g. v1.2.3');
  const spec={operation:'release-tag',work,tag,frameworkVersion:version,head,branch,sourceDigest:verification.digest,evidenceDigest:verification.evidenceDigest,deliveryId:delivery?.id??null,requiredChecks:requiredKeys,remoteChecks:[...latest.entries()].sort(),ciSnapshot:latestSnapshot??null};
  return {...spec,scopeDigest:digestJSON(spec),eligibleForOperatorReview:blockers.length===0,blockers,signed:false,published:false,note:'Local signed tag; remote tag publication requires a separate intent and approval. Review regression and live-client evidence independently before release.'};
}
function remoteTag(root,url,tag){
  const ref='refs/tags/'+tag,raw=git(root,['ls-remote','--refs',url,ref],{remote:true}).trim();
  if(!raw)return null;
  const lines=raw.split('\n'),[sha,name]=lines[0].split('\t');
  if(lines.length!==1||name!==ref||!oid(sha))throw Error('Unexpected remote tag identity');
  return sha;
}
function publicationCandidate(e,config,signedId){
  if(config.githubShipping!==true)throw Error('GitHub shipping disabled');
  const signed=e.db.prepare('SELECT * FROM delivery_intents WHERE id=?').get(signedId);
  if(signed?.status!=='signed-local')throw Error('Signed-local release intent required');
  const original=JSON.parse(signed.detail);
  if(original.operation!=='release-tag'||!tagPattern.test(original.tag))throw Error('Invalid signed release intent');
  const fresh=candidate(e,signed.work,config,original.tag);
  if(!fresh.eligibleForOperatorReview||fresh.head!==signed.expected_head||fresh.scopeDigest!==signed.diff_digest)throw Error('Signed release no longer matches current source, evidence or CI; review a new release');
  const root=e.root,url=remoteURL(root,config),ref='refs/tags/'+original.tag;
  const tagObject=git(root,['rev-parse','--verify',ref+'^{tag}']).trim();
  if(!oid(tagObject)||git(root,['rev-parse','--verify',ref+'^{commit}']).trim()!==fresh.head)throw Error('Signed annotated tag must target exact HEAD');
  git(root,['tag','-v',original.tag]);
  const attempts=e.db.prepare("SELECT detail FROM delivery_attempts WHERE intent=? AND outcome='signed-local' ORDER BY rowid DESC LIMIT 1").get(signedId);
  const recorded=attempts&&JSON.parse(attempts.detail);
  if(!recorded||recorded.tagObject!==tagObject)throw Error('Tag object not recorded by signing operation; no publication');
  if(remoteHead(root,url)!==fresh.head||remoteTag(root,url,original.tag)!==null)throw Error('Remote main moved or tag already exists');
  const spec={operation:'release-publish',work:signed.work,signedId,tag:original.tag,tagObject,head:fresh.head,url,sourceDigest:fresh.sourceDigest,evidenceDigest:fresh.evidenceDigest,releaseScope:fresh.scopeDigest};
  return {...spec,scopeDigest:digestJSON(spec)};
}
export function releaseCLI(root,config,args){
  const [cmd,key,...rest]=args;const e=new WorkflowEngine(root);try{
    if(cmd==='plan'&&key&&rest.length===0)return candidate(e,key,config);
    if(cmd==='prepare'&&key&&rest.length===2&&rest[0]==='--tag'){
      const guard=acquireGuard(e,'release-prepare',key);try{
        const d=candidate(e,key,config,rest[1]);if(!d.eligibleForOperatorReview)throw Error('Release blockers: '+d.blockers.join('; '));
        if(git(root,['tag','--list',d.tag]).trim())throw Error('Tag already exists');
        const id=randomUUID();e.tx(()=>{e.db.prepare('INSERT INTO delivery_intents VALUES(?,?,?,?,?,?,?,?)').run(id,key,'main',d.head,d.scopeDigest,'proposed',new Date().toISOString(),JSON.stringify(d));e.event(key,null,'release-prepared',{id,tag:d.tag,head:d.head});});
        return {id,...d};
      }finally{releaseGuard(e,guard);}
    }
    if(cmd==='prepare-publish'&&key&&rest.length===0){
      const signed=e.db.prepare('SELECT work FROM delivery_intents WHERE id=?').get(key);if(!signed)throw Error('Unknown signed release');
      const guard=acquireGuard(e,'release-prepare-publish',signed.work);try{
        const d=publicationCandidate(e,config,key),id=randomUUID();
        e.tx(()=>{e.db.prepare('INSERT INTO delivery_intents VALUES(?,?,?,?,?,?,?,?)').run(id,d.work,'main',d.head,d.scopeDigest,'proposed',new Date().toISOString(),JSON.stringify(d));e.event(d.work,null,'release-publication-prepared',{id,tag:d.tag,tagObject:d.tagObject});});
        return {id,...d,status:'proposed'};
      }finally{releaseGuard(e,guard);}
    }
    const i=key&&e.db.prepare('SELECT * FROM delivery_intents WHERE id=?').get(key);if(!i)throw Error('Unknown release intent');
    const d=JSON.parse(i.detail);if(!['release-tag','release-publish'].includes(d.operation))throw Error('Not a release intent');
    if(cmd==='request'&&rest.length===0)return new ApprovalRequests(e).request(i.work,{operation:d.operation,scopeDigest:i.diff_digest,head:i.expected_head,evidenceDigest:d.evidenceDigest,detail:{intentId:key}});
    if(cmd==='execute'&&rest.length===2&&rest[0]==='--approval'){
      const guard=acquireGuard(e,d.operation,i.work);let uncertain=false,attempt=null,consumed=null;
      try{
        if(i.status!=='proposed')throw Error('Release intent no longer proposed');
        if(d.operation==='release-publish'){
          const fresh=publicationCandidate(e,config,d.signedId);if(fresh.scopeDigest!==i.diff_digest)throw Error('Publication inputs changed');
          consumed=new ApprovalConsume(e,config).consume(rest[1],d.operation,{intentId:key,work:i.work,scopeDigest:i.diff_digest,head:i.expected_head,evidenceDigest:d.evidenceDigest});
          attempt=randomUUID();e.tx(()=>{e.db.prepare('INSERT INTO delivery_attempts VALUES(?,?,?,?,?,?)').run(attempt,key,rest[1],new Date().toISOString(),'running','{}');e.db.prepare("UPDATE delivery_intents SET status='executing' WHERE id=?").run(key);});
          uncertain=true;
          git(root,['push','--no-verify','--no-follow-tags','--recurse-submodules=no',d.url,`${d.tagObject}:refs/tags/${d.tag}`],{remote:true});
          if(remoteTag(root,d.url,d.tag)!==d.tagObject||remoteHead(root,d.url)!==d.head)throw Error('Remote confirmation failed');
          e.tx(()=>{e.db.prepare("UPDATE delivery_intents SET status='tag-published' WHERE id=?").run(key);e.db.prepare("UPDATE delivery_attempts SET outcome='tag-published',detail=? WHERE id=?").run(JSON.stringify({tag:d.tag,tagObject:d.tagObject,head:d.head}),attempt);e.db.prepare("UPDATE approval_consumptions SET outcome='tag-published' WHERE id=?").run(consumed.consumptionId);e.event(i.work,null,'release-tag-published',{id:key,tag:d.tag,tagObject:d.tagObject});});
          uncertain=false;return {id:key,status:'tag-published',tag:d.tag,tagObject:d.tagObject,head:d.head,published:true,githubReleaseObject:false};
        }
        const fresh=candidate(e,i.work,config,d.tag);if(!fresh.eligibleForOperatorReview||fresh.scopeDigest!==i.diff_digest)throw Error('Release inputs changed');
        const reviewed=gitPreflight(e,i.work,{operation:'push',config});if(reviewed.head!==d.head||remoteHead(root,reviewed.url)!==d.head)throw Error('Exact remote HEAD not confirmed');
        if(git(root,['tag','--list',d.tag]).trim())throw Error('Tag already exists');
        consumed=new ApprovalConsume(e,config).consume(rest[1],'release-tag',{intentId:key,work:i.work,scopeDigest:i.diff_digest,head:i.expected_head,evidenceDigest:d.evidenceDigest});
        attempt=randomUUID();e.tx(()=>{e.db.prepare('INSERT INTO delivery_attempts VALUES(?,?,?,?,?,?)').run(attempt,key,rest[1],new Date().toISOString(),'running','{}');e.db.prepare("UPDATE delivery_intents SET status='executing' WHERE id=?").run(key);});
        uncertain=true;git(root,['tag','-s',d.tag,d.head,'-m',`Verified work ${i.work}`]);
        if(git(root,['rev-parse',`${d.tag}^{commit}`]).trim()!==d.head)throw Error('Tag target mismatch');git(root,['tag','-v',d.tag]);
        const tagObject=git(root,['rev-parse','--verify','refs/tags/'+d.tag+'^{tag}']).trim();if(!oid(tagObject))throw Error('Invalid signed tag object');
        e.tx(()=>{e.db.prepare("UPDATE delivery_intents SET status='signed-local' WHERE id=?").run(key);e.db.prepare("UPDATE delivery_attempts SET outcome='signed-local',detail=? WHERE id=?").run(JSON.stringify({tag:d.tag,head:d.head,tagObject}),attempt);e.db.prepare("UPDATE approval_consumptions SET outcome='signed-local' WHERE id=?").run(consumed.consumptionId);e.event(i.work,null,'release-signed-local',{id:key,tag:d.tag,head:d.head});});
        uncertain=false;return {id:key,status:'signed-local',tag:d.tag,tagObject,head:d.head,published:false};
      }catch(err){if(uncertain){e.tx(()=>{e.db.prepare("UPDATE delivery_intents SET status='uncertain' WHERE id=?").run(key);e.db.prepare("UPDATE delivery_attempts SET outcome='uncertain' WHERE id=?").run(attempt);e.db.prepare("UPDATE approval_consumptions SET outcome='uncertain' WHERE id=?").run(consumed.consumptionId);});return {id:key,status:'uncertain',guard,reason:'Inspect local and remote tag/signature before reconciliation; no automatic deletion or retry'};}throw err;}finally{if(!uncertain)releaseGuard(e,guard);}
    }
    throw Error('release plan WORK | prepare WORK --tag TAG | prepare-publish SIGNED-INTENT | request INTENT | execute INTENT --approval ID');
  }finally{e.close();}
}
