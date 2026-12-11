import {randomUUID} from 'node:crypto';
import {WorkflowEngine} from '../workflow/engine.mjs';
import {evaluateGates,digestJSON} from '../verification/gates.mjs';
import {git} from '../delivery/git.mjs';
import {gitPreflight,remoteHead} from '../delivery/preflight.mjs';
import {ApprovalRequests} from '../approvals/requests.mjs';
import {ApprovalConsume} from '../approvals/consume.mjs';
import {acquireGuard,releaseGuard} from '../security/guard.mjs';
import {version} from '../../src/install.mjs';
const tagPattern=/^v[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?$/;
function candidate(e,work,config,tag=null){
  const verification=evaluateGates(e,work);const head=git(e.root,['rev-parse','HEAD']).trim(),branch=git(e.root,['symbolic-ref','--short','HEAD']).trim();
  const dirty=Boolean(git(e.root,['status','--porcelain','--untracked-files=normal']).trim());
  const delivery=e.db.prepare("SELECT id,status,expected_head,detail FROM delivery_intents WHERE work=? AND status='remote-verified' ORDER BY created_at DESC LIMIT 1").get(work)??null;
  const blockers=[...verification.blockers,...(branch==='main'?[]:['Not on main']),...(dirty?['Checkout not clean']:[]),...(delivery?.expected_head===head?[]:['Exact HEAD not remote-verified'])];
  const checks=delivery?e.db.prepare('SELECT name,status,commit_sha,detail FROM remote_checks WHERE intent=? ORDER BY rowid DESC').all(delivery.id):[];
  const latestSnapshot=checks.length?JSON.parse(checks[0].detail).snapshot:null;
  const latest=new Map();for(const c of checks)if(latestSnapshot&&c.commit_sha===head&&JSON.parse(c.detail).snapshot===latestSnapshot&&!latest.has(c.name))latest.set(c.name,c.status);
  if(!latest.size||[...latest.values()].some(s=>s!=='passed'))blockers.push('No all-passing remote CI evidence for exact HEAD');
  const required=verification.runs.filter(r=>r.outcome==='passed');
  if(!required.length)blockers.push('Independent evidence required');
  if(tag!==null&&!tagPattern.test(tag))throw Error('Explicit semver tag required, e.g. v1.2.3');
  const spec={operation:'release-tag',work,tag,frameworkVersion:version,head,branch,sourceDigest:verification.digest,evidenceDigest:verification.evidenceDigest,deliveryId:delivery?.id??null,remoteChecks:[...latest.entries()].sort()};
  return {...spec,scopeDigest:digestJSON(spec),eligibleForOperatorReview:blockers.length===0,blockers,signed:false,published:false,note:'Local signed tag only; separate release publication is not implemented. Review framework regression and live-client evidence independently before release.'};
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
    const i=key&&e.db.prepare('SELECT * FROM delivery_intents WHERE id=?').get(key);if(!i)throw Error('Unknown release intent');
    const d=JSON.parse(i.detail);if(d.operation!=='release-tag')throw Error('Not a release intent');
    if(cmd==='request'&&rest.length===0)return new ApprovalRequests(e).request(i.work,{operation:d.operation,scopeDigest:i.diff_digest,head:i.expected_head,evidenceDigest:d.evidenceDigest,detail:{intentId:key}});
    if(cmd==='execute'&&rest.length===2&&rest[0]==='--approval'){
      const guard=acquireGuard(e,'release-tag',i.work);let uncertain=false,attempt=null,consumed=null;
      try{
        if(i.status!=='proposed')throw Error('Release intent no longer proposed');
        const fresh=candidate(e,i.work,config,d.tag);if(!fresh.eligibleForOperatorReview||fresh.scopeDigest!==i.diff_digest)throw Error('Release inputs changed');
        const reviewed=gitPreflight(e,i.work,{operation:'push',config});if(reviewed.head!==d.head||remoteHead(root,reviewed.url)!==d.head)throw Error('Exact remote HEAD not confirmed');
        if(git(root,['tag','--list',d.tag]).trim())throw Error('Tag already exists');
        consumed=new ApprovalConsume(e,config).consume(rest[1],'release-tag',{intentId:key,work:i.work,scopeDigest:i.diff_digest,head:i.expected_head,evidenceDigest:d.evidenceDigest});
        attempt=randomUUID();e.tx(()=>{e.db.prepare('INSERT INTO delivery_attempts VALUES(?,?,?,?,?,?)').run(attempt,key,rest[1],new Date().toISOString(),'running','{}');e.db.prepare("UPDATE delivery_intents SET status='executing' WHERE id=?").run(key);});
        uncertain=true;git(root,['tag','-s',d.tag,d.head,'-m',`Verified work ${i.work}`]);
        if(git(root,['rev-parse',`${d.tag}^{commit}`]).trim()!==d.head)throw Error('Tag target mismatch');git(root,['tag','-v',d.tag]);
        e.tx(()=>{e.db.prepare("UPDATE delivery_intents SET status='signed-local' WHERE id=?").run(key);e.db.prepare("UPDATE delivery_attempts SET outcome='signed-local',detail=? WHERE id=?").run(JSON.stringify({tag:d.tag,head:d.head}),attempt);e.db.prepare("UPDATE approval_consumptions SET outcome='signed-local' WHERE id=?").run(consumed.consumptionId);e.event(i.work,null,'release-signed-local',{id:key,tag:d.tag,head:d.head});});
        uncertain=false;return {id:key,status:'signed-local',tag:d.tag,head:d.head,published:false};
      }catch(err){if(uncertain){e.tx(()=>{e.db.prepare("UPDATE delivery_intents SET status='uncertain' WHERE id=?").run(key);e.db.prepare("UPDATE delivery_attempts SET outcome='uncertain' WHERE id=?").run(attempt);e.db.prepare("UPDATE approval_consumptions SET outcome='uncertain' WHERE id=?").run(consumed.consumptionId);});return {id:key,status:'uncertain',guard,reason:'Inspect local tag/signature before reconciliation; no automatic deletion or retry'};}throw err;}finally{if(!uncertain)releaseGuard(e,guard);}
    }
    throw Error('release plan WORK | prepare WORK --tag TAG | request INTENT | execute INTENT --approval ID');
  }finally{e.close();}
}
