import {randomUUID} from 'node:crypto';
import {gitPreflight,remoteHead} from './preflight.mjs';
import {git} from './git.mjs';
import {RemoteChecks} from './ci.mjs';
import {ApprovalConsume} from '../approvals/consume.mjs';
import {ApprovalRequests} from '../approvals/requests.mjs';
import {evaluateGates} from '../verification/gates.mjs';
import {acquireGuard,releaseGuard} from '../security/guard.mjs';

export class DeliveryController {
  constructor(engine,config={}){this.engine=engine;this.db=engine.db;this.config=config;this.ci=new RemoteChecks(engine);this.consume=new ApprovalConsume(engine,config);}
  prepare(work,{branch='main',operation='local-commit',message=null}={}){
    const guard=acquireGuard(this.engine,'delivery-prepare',work);
    try{
      const gates=evaluateGates(this.engine,work);if(!gates.verified)throw Error('Current independent verification required');
      const preflight=gitPreflight(this.engine,work,{branch,operation,message,config:this.config});
      if(preflight.sourceDigest!==gates.digest)throw Error('Source changed after verification');
      const id=randomUUID(),detail={...preflight,evidenceDigest:gates.evidenceDigest};
      this.engine.tx(()=>{this.db.prepare('INSERT INTO delivery_intents VALUES(?,?,?,?,?,?,?,?)').run(id,work,branch,preflight.head,preflight.scopeDigest,'proposed',new Date().toISOString(),JSON.stringify(detail));this.engine.event(work,null,'delivery-prepared',{id,operation,scopeDigest:preflight.scopeDigest});});
      return {id,work,status:'proposed',...detail,approvalBody:{work,operation,scopeDigest:preflight.scopeDigest,head:preflight.head,evidenceDigest:gates.evidenceDigest,detail:{intentId:id}}};
    }finally{releaseGuard(this.engine,guard);}
  }
  inspect(id){const intent=this.db.prepare('SELECT * FROM delivery_intents WHERE id=?').get(id);if(!intent)throw Error('Unknown delivery intent');return {...intent,detail:JSON.parse(intent.detail),attempts:this.db.prepare('SELECT * FROM delivery_attempts WHERE intent=? ORDER BY at').all(id),remoteChecks:this.ci.list(id)};}
  status(id){return this.inspect(id);}
  request(id){const i=this.inspect(id),d=i.detail;if(!['local-commit','push'].includes(d.operation))throw Error('Not a commit/push intent');return new ApprovalRequests(this.engine).request(i.work,{operation:d.operation,scopeDigest:i.diff_digest,head:i.expected_head,evidenceDigest:d.evidenceDigest,detail:{intentId:id}});}
  execute(id,{approvalId}={}){
    const intent=this.inspect(id),d=intent.detail;if(!['local-commit','push'].includes(d.operation)||intent.status!=='proposed'||!approvalId)throw Error('Proposed intent and fresh approval required');
    if(d.operation==='push'&&this.config.githubShipping!==true)throw Error('GitHub shipping disabled');
    const guard=acquireGuard(this.engine,'delivery-execute',intent.work);let uncertain=false,attemptId=null,consumed=null;
    try{
      const fresh=gitPreflight(this.engine,intent.work,{branch:intent.branch,operation:d.operation,message:d.message,config:this.config});
      if(fresh.scopeDigest!==intent.diff_digest)throw Error('Checkout/index/remote changed; prepare and approve again');
      if(d.operation==='push'&&remoteHead(this.engine.root,d.url)!==d.parent)throw Error('Remote main moved or is not direct parent; no push');
      consumed=this.consume.consume(approvalId,d.operation,{intentId:id,work:intent.work,scopeDigest:intent.diff_digest,head:intent.expected_head,evidenceDigest:d.evidenceDigest});
      attemptId=randomUUID();this.engine.tx(()=>{this.db.prepare('INSERT INTO delivery_attempts VALUES(?,?,?,?,?,?)').run(attemptId,id,approvalId,new Date().toISOString(),'running',JSON.stringify({operation:d.operation,expectedHead:d.head}));this.db.prepare("UPDATE delivery_intents SET status='executing' WHERE id=?").run(id);});
      uncertain=true;let commit;
      if(d.operation==='local-commit'){
        commit=git(this.engine.root,['commit-tree',d.tree,'-p',d.head],{input:d.message+'\n'}).trim();
        if(!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit))throw Error('Unexpected commit object');
        if(gitPreflight(this.engine,intent.work,{operation:d.operation,message:d.message,config:this.config}).scopeDigest!==intent.diff_digest)throw Error('Source changed before ref update');
        git(this.engine.root,['update-ref','refs/heads/main',commit,d.head]);
        if(git(this.engine.root,['rev-parse','HEAD']).trim()!==commit)throw Error('Local commit not confirmed');
      }else if(d.operation==='push'){
        commit=d.head;
        git(this.engine.root,['push','--no-verify','--no-follow-tags','--recurse-submodules=no',d.url,`${commit}:refs/heads/main`],{remote:true});
        if(remoteHead(this.engine.root,d.url)!==commit)throw Error('Remote confirmation unavailable');
      }else throw Error('Unsupported delivery operation');
      const status=d.operation==='push'?'remote-verified':'local-committed';
      this.engine.tx(()=>{this.db.prepare('UPDATE delivery_attempts SET outcome=?,detail=? WHERE id=?').run(status,JSON.stringify({commit}),attemptId);this.db.prepare('UPDATE delivery_intents SET status=? WHERE id=?').run(status,id);this.db.prepare('UPDATE approval_consumptions SET outcome=? WHERE id=?').run(status,consumed.consumptionId);this.engine.event(intent.work,null,'delivery-'+status,{id,commit});});
      uncertain=false;return {id,attemptId,status,commit};
    }catch(err){
      if(uncertain){this.engine.tx(()=>{this.db.prepare("UPDATE delivery_attempts SET outcome='uncertain' WHERE id=?").run(attemptId);this.db.prepare("UPDATE delivery_intents SET status='uncertain' WHERE id=?").run(id);this.db.prepare("UPDATE approval_consumptions SET outcome='uncertain' WHERE id=?").run(consumed.consumptionId);});return {id,attemptId,status:'uncertain',guard,reason:'Inspect local/remote Git before reconciling; never retry automatically'};}
      throw err;
    }finally{if(!uncertain)releaseGuard(this.engine,guard);}
  }
}
