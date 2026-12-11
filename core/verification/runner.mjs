import fs from 'node:fs';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {CheckRegistry} from './registry.mjs';
import {runProcess} from '../execution/adapters.mjs';
import {sourceSnapshot,snapshotDigest,isolationLauncher,prepareWorkspace,launcherEnvironment} from '../parallel/runtime-workspace.mjs';
import {snapshot,compareSnapshots} from '../execution/snapshot.mjs';
import {acquireGuard,releaseGuard} from '../security/guard.mjs';
import {digestJSON,gateWork,roleEvidence,evaluateGates} from './gates.mjs';

// Distinguish a known command exit from a failed integrity audit. Legacy
// generic failures cannot be used to authorize command-failure repair.
export function classifyCheckResult(result,auditFailure=null){
  if(!result||!['ok','exit'].includes(result.kind))return {outcome:'interrupted',failureReason:'interrupted'};
  if(auditFailure!==null)return {outcome:'failed',failureReason:auditFailure};
  if(result.kind==='ok')return {outcome:'passed',failureReason:null};
  return {outcome:'failed',failureReason:Number.isInteger(result.code)&&result.code>=1&&result.code<=124?'command-exit':'unclassified-exit'};
}

export class VerificationRunner {
  constructor(engine,config={}){this.engine=engine;this.db=engine.db;this.config=config;this.registry=new CheckRegistry(engine);}
  async run(work,{dryRun=true,confirmedIsolated=false}={}){
    const e=this.engine,checks=this.registry.list(work);e.status(work);
    if(dryRun)return {work,state:'verification-pending',checks:checks.map(c=>({id:c.id,outcome:'skipped'}))};
    if(!confirmedIsolated)throw Error('Explicit isolated checkout confirmation required');
    const launcher=isolationLauncher(e.root,this.config),id=acquireGuard(e,'verification',work);
    let uncertain=false;
    try{
      const base=sourceSnapshot(e.root),digest=snapshotDigest(base),gate=gateWork(e,work),roles=roleEvidence(e,gate,digest);
      if(e.cancellation(work))return {work,state:'cancelled',blockers:['Work cancelled by operator']};
      if(roles.blockers.length||!checks.some(c=>c.required))return {work,state:'verification-pending',blockers:[...roles.blockers,...(!checks.some(c=>c.required)?['No required checks']:[])]};
      const session=randomUUID();this.db.prepare('INSERT INTO verification_sessions VALUES(?,?,?,?,?,?,?)').run(session,work,gate,digest,digestJSON(checks),'running',new Date().toISOString());
      for(const check of checks){
        const dir=fs.mkdtempSync(path.join(e.dir,'verification-'));const checkout=prepareWorkspace(e.root,{dir},base,this.config);
        const cwd=check.cwd??'.';if(cwd!=='.'&&(!/^[A-Za-z0-9_.\/-]+$/.test(cwd)||cwd.startsWith('/')||cwd.split('/').some(p=>!p||p==='.'||p==='..')||base.get(cwd)?.kind!=='dir'))throw Error('Check cwd must be an audited project directory');
        const runId=randomUUID(),started=new Date().toISOString();
        // Only trusted operator registered commands; sandbox receives no controller credentials.
        const env={...launcherEnvironment(),AID_CHECK_CWD:cwd,AID_SANDBOX_MODE:'check'};
        let result;try{result=await runProcess(launcher,['--workspace',checkout.root,'--',...check.argv],{cwd:checkout.root,timeoutMs:check.timeout_ms,env});}catch{result={kind:'uncertain'};}
        uncertain=!result||!['ok','exit'].includes(result.kind);
        let auditFailure=null,hashes=[];
        if(!uncertain){
          // Scope and artifact failures must never be treated as source bugs.
          try{
            const after=snapshot(checkout.root),changed=compareSnapshots(checkout.before,after,check.expectedArtifacts);
            if(changed.violations.length)auditFailure='scope-violation';
            for(const rel of check.expectedArtifacts){
              const p=path.resolve(checkout.root,rel);
              if(!p.startsWith(checkout.root+path.sep)||!after.get(rel)||after.get(rel).kind!=='file'||!changed.changed.includes(rel)){
                auditFailure??='artifact-invalid';continue;
              }
              hashes.push({path:rel,digest:after.get(rel).hash});
            }
          }catch{auditFailure='snapshot-audit-failed';hashes=[];}
        }
        const {outcome,failureReason}=classifyCheckResult(result,auditFailure);
        const code=result?.kind==='ok'?0:result?.kind==='exit'?result.code:null;
        // Do not store raw untrusted output/credentials. Hash it for local audit only.
        const summary=`${outcome}; stdout digest ${createHash('sha256').update(result?.stdout??'').digest('hex')}`;
        e.tx(()=>{this.db.prepare('INSERT INTO check_runs VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(runId,check.id,work,digest,null,started,new Date().toISOString(),code,outcome,summary,JSON.stringify(hashes),0,failureReason);this.db.prepare('INSERT INTO verification_session_runs VALUES(?,?)').run(session,runId);e.event(work,null,'independent-check',{check:check.id,run:runId,outcome,failureReason,digest});});
        if(uncertain)return {work,state:'recovery-required',guard:id,session,reason:'Check termination uncertain; retain workspace'};
        if(snapshotDigest(sourceSnapshot(e.root))!==digest)throw Error('Original source changed during checks');
        // Retain audit copies until explicitly reviewed; never remove project content.
      }
      this.db.prepare("UPDATE verification_sessions SET state='finished' WHERE id=?").run(session);
      const report=evaluateGates(e,work);return {...report,state:report.verified?'verified':'verification-pending'};
    }finally{if(!uncertain)releaseGuard(e,id);}
  }
}
