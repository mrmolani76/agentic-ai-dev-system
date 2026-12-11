import {createHash,randomUUID} from 'node:crypto';
import {parseResult} from '../execution/result.mjs';
const digest=s=>createHash('sha256').update(s,'utf8').digest('hex');
const now=()=>new Date().toISOString();
export const MAX_PROMPT_BYTES=96*1024;
// Scheduler-mediated, dependency-only handoffs. Not a peer-to-peer transport or a security boundary.
export class Mailbox {
 constructor(engine){
  this.engine=engine;this.db=engine.db;
  this.db.exec(`CREATE TABLE IF NOT EXISTS agent_messages(
   id TEXT PRIMARY KEY, work TEXT NOT NULL, sender TEXT NOT NULL, sender_attempt INTEGER NOT NULL,
   recipient TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind='handoff'), version INTEGER NOT NULL CHECK(version=1),
   digest TEXT NOT NULL, at TEXT NOT NULL, UNIQUE(work,sender,sender_attempt,recipient),
   FOREIGN KEY(work,sender,sender_attempt) REFERENCES execution_results(work,task,attempt),
   FOREIGN KEY(work,recipient) REFERENCES tasks(work,id));
   CREATE TABLE IF NOT EXISTS agent_receipts(
    message TEXT NOT NULL REFERENCES agent_messages(id), recipient_attempt INTEGER NOT NULL,
    offered_at TEXT NOT NULL, response_at TEXT, PRIMARY KEY(message,recipient_attempt));`);
 }
 // Called within the caller's SQLite transaction. Existing messages are immutable.
 publish(work,source,attempt,plan){
  const row=this.db.prepare('SELECT result,at FROM execution_results WHERE work=? AND task=? AND attempt=?').get(work,source.id,attempt);
  const state=this.db.prepare('SELECT state,attempts FROM tasks WHERE work=? AND id=?').get(work,source.id);
  if(!row||state?.state!=='passed'||state.attempts!==attempt)throw Error('Handoff requires current passed dependency');
  const result=parseResult(row.result,work,source);
  if(result.status!=='passed')throw Error('Handoff result is not passed');
  const checksum=digest(row.result),out=[];
  for(const target of plan.tasks.filter(t=>t.deps.includes(source.id))){
   const existing=this.db.prepare('SELECT * FROM agent_messages WHERE work=? AND sender=? AND sender_attempt=? AND recipient=?').get(work,source.id,attempt,target.id);
   if(existing){if(existing.digest!==checksum)throw Error('Handoff digest mismatch');out.push(existing.id);continue;}
   const id=randomUUID();this.db.prepare('INSERT INTO agent_messages VALUES(?,?,?,?,?,?,?,?,?)').run(id,work,source.id,attempt,target.id,'handoff',1,checksum,now());
   this.engine.event(work,source.id,'message-published',{messageId:id,recipient:target.id,senderAttempt:attempt,kind:'handoff',version:1});out.push(id);
  }
  return out;
 }
 // A receipt is an offer by the scheduler, not proof the agent read the prompt.
 prepare(work,task,token,plan){return this.engine.tx(()=>{
  const active=this.db.prepare('SELECT state,attempts,token FROM tasks WHERE work=? AND id=?').get(work,task.id);
  if(active?.state!=='running'||active.token!==token)throw Error('Invalid active recipient claim');
  const results=[],messages=[];
  for(const id of task.deps){
   const source=plan.tasks.find(t=>t.id===id),state=this.db.prepare('SELECT state,attempts FROM tasks WHERE work=? AND id=?').get(work,id);
   if(!source||state?.state!=='passed')throw Error('Dependency not passed');
   // Lazy backfill of Phase 03 results: no synthetic delivery receipts.
   this.publish(work,source,state.attempts,plan);
   const row=this.db.prepare(`SELECT m.*,r.result FROM agent_messages m JOIN execution_results r ON r.work=m.work AND r.task=m.sender AND r.attempt=m.sender_attempt WHERE m.work=? AND m.sender=? AND m.sender_attempt=? AND m.recipient=?`).get(work,id,state.attempts,task.id);
   if(!row||digest(row.result)!==row.digest)throw Error('Missing or altered handoff');
   const r=parseResult(row.result,work,source);if(r.status!=='passed')throw Error('Handoff result not passed');
   results.push(r);messages.push({messageId:row.id,version:row.version,kind:row.kind,senderTask:row.sender,senderRole:r.role,senderAttempt:row.sender_attempt,recipientTask:row.recipient,recipientAttempt:active.attempts});
  }
  if(Buffer.byteLength(JSON.stringify({results,messages}),'utf8')>MAX_PROMPT_BYTES)throw Error('Dependency context exceeds safe prompt budget');
  for(const m of messages){
   const inserted=this.db.prepare('INSERT OR IGNORE INTO agent_receipts(message,recipient_attempt,offered_at) VALUES(?,?,?)').run(m.messageId,active.attempts,now());
   if(inserted.changes)this.engine.event(work,task.id,'message-offered',{messageId:m.messageId,senderTask:m.senderTask,recipientAttempt:active.attempts});
  }
  return {results,messages};
 });}
 // Called only from a transaction recording a valid response, even a reported failure.
 recordResponse(work,task,attempt){
  const rows=this.db.prepare(`SELECT r.message FROM agent_receipts r JOIN agent_messages m ON m.id=r.message WHERE m.work=? AND m.recipient=? AND r.recipient_attempt=? AND r.response_at IS NULL ORDER BY m.id`).all(work,task,attempt);
  for(const row of rows){this.db.prepare('UPDATE agent_receipts SET response_at=? WHERE message=? AND recipient_attempt=?').run(now(),row.message,attempt);this.engine.event(work,task,'message-response-recorded',{messageId:row.message,recipientAttempt:attempt});}
 }
 history(work){
  if(!this.db.prepare('SELECT 1 FROM execution_plans WHERE work=?').get(work))throw Error('Unknown execution work');
  return this.db.prepare('SELECT * FROM agent_messages WHERE work=? ORDER BY rowid').all(work).map(m=>({messageId:m.id,workId:m.work,senderTask:m.sender,senderAttempt:m.sender_attempt,recipientTask:m.recipient,kind:m.kind,version:m.version,publishedAt:m.at,digest:m.digest,receipts:this.db.prepare('SELECT recipient_attempt AS attempt,offered_at AS offeredAt,response_at AS responseRecordedAt FROM agent_receipts WHERE message=? ORDER BY recipient_attempt').all(m.id)}));
 }
}
