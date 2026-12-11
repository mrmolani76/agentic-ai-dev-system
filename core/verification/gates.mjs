import {createHash} from 'node:crypto';
import {CheckRegistry} from './registry.mjs';
import {sourceSnapshot,snapshotDigest} from '../parallel/runtime-workspace.mjs';
export const digestJSON=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const ROLES=['tester','reviewer','security'];
export function gateWork(engine,work){
  engine.status(work);
  const row=engine.db.prepare("SELECT a.repair_task,a.detail FROM repair_attempts a JOIN repair_cycles c ON c.id=a.cycle WHERE c.work=? AND a.state='role-gates-passed' ORDER BY a.attempt DESC LIMIT 1").get(work);
  return row?.repair_task??work;
}
export function roleEvidence(engine,work,digest){
  const state=engine.status(work);const evidence=[];const blockers=[];
  for(const role of ROLES){
    const tasks=state.tasks.filter(t=>t.role===role&&!t.writer);
    if(!tasks.length)blockers.push(`Missing ${role}`);
    for(const t of tasks){
      const event=engine.db.prepare("SELECT seq,detail FROM events WHERE work=? AND task=? AND type='observed-result-snapshot' ORDER BY seq DESC LIMIT 1").get(work,t.id);
      const d=event&&JSON.parse(event.detail);
      if(t.state!=='passed'||!d||d.attempt!==t.attempts||d.status!=='passed'||d.digest!==digest)blockers.push(`Missing current gate evidence: ${t.id}`);
      else evidence.push({task:t.id,attempt:t.attempts,seq:event.seq,digest:d.digest});
    }
  }
  if(state.state!=='verified')blockers.push('Scheduler work incomplete');
  return {evidence,blockers};
}
export function evaluateGates(engine,work){
  const digest=snapshotDigest(sourceSnapshot(engine.root)),gate=gateWork(engine,work);
  const roles=roleEvidence(engine,gate,digest),checks=new CheckRegistry(engine).list(work),defs=digestJSON(checks);
  const session=engine.db.prepare('SELECT * FROM verification_sessions WHERE work=? ORDER BY rowid DESC LIMIT 1').get(work);
  const blockers=[...roles.blockers,...(engine.cancellation(work)?['Work cancelled by operator']:[])];const runs=session?engine.db.prepare('SELECT r.* FROM verification_session_runs s JOIN check_runs r ON r.id=s.run WHERE s.session=? ORDER BY r.check_id').all(session.id):[];
  if(!checks.some(c=>c.required))blockers.push('No required independent checks registered');
  if(!session||session.state!=='finished'||session.gate_work!==gate||session.digest!==digest||session.definitions_digest!==defs)blockers.push('No complete verification session for current source and definitions');
  if(session&&engine.db.prepare('SELECT 1 FROM check_invalidations WHERE work=? AND at>=? LIMIT 1').get(work,session.at))blockers.push('Checks invalidated after session start');
  for(const check of checks.filter(c=>c.required)){
    const r=runs.find(r=>r.check_id===check.id);
    if(!r||r.snapshot_digest!==digest||r.outcome!=='passed'||r.exit_code!==0)blockers.push(`Required check not passed: ${check.id}`);
  }
  const verified=blockers.length===0;
  return {work,gateWork:gate,digest,session:session?.id??null,verified,blockers,roleEvidence:roles.evidence,runs,evidenceDigest:verified?digestJSON({work,gate,digest,defs,session:session.id,roles:roles.evidence,runs}):null};
}
