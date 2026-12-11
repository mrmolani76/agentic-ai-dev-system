import fs from 'node:fs';
import path from 'node:path';
import {createHash, randomUUID} from 'node:crypto';

const categories = ['bugs','changes','decisions','testing','ci-reports','approvals','logs','memory','handoffs'];
const statusDirs = ['todo','inprogress','completed','blocked'];
const hash = data => createHash('sha256').update(data).digest('hex');
const marker = '<!-- aid-tracker-v1 sha256:';
const idPattern = /^WORK-[0-9a-f-]{36}$/i;
const stat = p => { try { return fs.lstatSync(p); } catch (e) { if(e.code==='ENOENT') return null; throw e; } };
// This is a best-effort display filter, not a secret scanner. Input must already be sanitized.
function display(value) {
 return String(value ?? '').replace(/\b(?:gh[pousr]_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{16,}|sk-[A-Za-z0-9_-]{16,})\b/g,'[REDACTED]')
  .replace(/\b(bearer\s+)[^\s,;]+/gi,'$1[REDACTED]')
  .replace(/\b((?:password|secret|api[_ -]?key|access[_ -]?token|token)\s*[:=]\s*)[^\s,;]+/gi,'$1[REDACTED]')
  .replace(/[\x00-\x1f\x7f]/g,' ').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])).replace(/[\\`*_[\]#|!~]/g,'\\$&');
}
function checkedText(value,field,max=16000) {
 if(typeof value!=='string'||!value.trim()||value.length>max) throw Error('Invalid '+field);
 return value.trim();
}
function safeFile(root,rel) {
 const parts=rel.split('/'); let dest=root;
 if(parts.some(s=>!s||s==='.'||s==='..'||s.includes('\\'))) throw Error('Unsafe tracker path');
 for(const [i,part] of parts.entries()) {
  dest=path.join(dest,part); const s=stat(dest); const last=i===parts.length-1;
  if(s&&(s.isSymbolicLink()||(last?!s.isFile():!s.isDirectory()))) throw Error('Unsafe tracker path: '+rel);
 }
 return dest;
}
function verifyOwned(file) {
 const s=stat(file); if(!s)return;
 if(s.size>32*1024*1024)throw Error('Oversized existing tracker file: '+file);
 const content=fs.readFileSync(file,'utf8');
 const m=content.match(/^<!-- aid-tracker-v1 sha256:([a-f0-9]{64}) -->\n/);
 if(!m||hash(content.slice(m[0].length))!==m[1])throw Error('Existing or locally edited tracker file preserved: '+file);
}
function writeManaged(root,rel,body) {
 const file=safeFile(root,rel); verifyOwned(file);
 const data=marker+hash(body)+' -->\n'+body;
 if(stat(file)&&fs.readFileSync(file,'utf8')===data)return;
 fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
 safeFile(root,rel);
 const tmp=path.join(path.dirname(file),'.aid-'+randomUUID()+'.tmp');
 try { fs.writeFileSync(tmp,data,{flag:'wx',mode:0o600}); verifyOwned(file); fs.renameSync(tmp,file); }
 finally { if(stat(tmp))fs.unlinkSync(tmp); }
}
const header=(name,lines=[])=>['# '+name,'','Generated from local SQLite. Do not edit this projection directly.','',...lines,''].join('\n');
const workLink=id=>`- [${id}](../agent-runs/tracker/${id}.md)`;
const noteLine=n=>`- ${display(n.at)} | ${display(n.work)}${n.task?' / '+display(n.task):''} | ${display(n.title)}: ${display(n.detail)}${n.paths.length?' | Paths: '+n.paths.map(display).join(', '):''}`;
function bucket(status,tasks) {
 if(status==='verified')return 'completed';
 if(status==='blocked'||status==='cancelled')return 'blocked';
 if(status==='inprogress'||tasks.some(t=>t.attempts>0))return 'inprogress';
 return 'todo';
}
export class WorkTracker {
 constructor(engine) {
  this.engine=engine; this.root=engine.root; this.db=engine.db;
  this.db.exec(`CREATE TABLE IF NOT EXISTS tracker_notes(
   id TEXT PRIMARY KEY, work TEXT NOT NULL REFERENCES works(id), task TEXT,
   kind TEXT NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL, paths TEXT NOT NULL,
   at TEXT NOT NULL, FOREIGN KEY(work,task) REFERENCES tasks(work,id));`);
 }
 record(work,input) {
  if(!idPattern.test(work)||!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid work or note');
  const {kind,title,detail,taskId=null,paths=[]}=input;
  if(!categories.includes(kind))throw Error('Unknown note category');
  if(Object.keys(input).some(k=>!['kind','title','detail','taskId','paths'].includes(k)))throw Error('Unknown note field');
  if(taskId!==null&&(typeof taskId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(taskId)))throw Error('Invalid task ID');
  if(!Array.isArray(paths)||paths.length>100||paths.some(p=>typeof p!=='string'||!p||p.length>512||p.includes('\\')||p.includes('\0')||p.startsWith('/')||/^[a-z]:/i.test(p)||p.split('/').some(x=>!x||x==='.'||x==='..')))throw Error('Invalid relative paths');
  const note={id:randomUUID(),work,task:taskId,kind,title:checkedText(title,'title',250),detail:checkedText(detail,'detail'),paths,at:new Date().toISOString()};
  return this.engine.tx(()=>{
   if(!this.db.prepare('SELECT 1 FROM works WHERE id=?').get(work))throw Error('Unknown work');
   if(taskId!==null&&!this.db.prepare('SELECT 1 FROM tasks WHERE work=? AND id=?').get(work,taskId))throw Error('Unknown task');
   this.db.prepare('INSERT INTO tracker_notes VALUES(?,?,?,?,?,?,?,?)').run(note.id,work,taskId,kind,note.title,note.detail,JSON.stringify(paths),note.at);
   return note.id;
  });
 }
 sync() {
  // Serialize projections with workflow mutations. Each file is atomic; a partial export can be regenerated.
  return this.engine.tx(()=>{
   const works=this.db.prepare('SELECT * FROM works ORDER BY created,id').all();
   const notes=this.db.prepare('SELECT * FROM tracker_notes ORDER BY at,id').all().map(n=>({...n,paths:JSON.parse(n.paths)}));
   const files=new Map(); const groups=Object.fromEntries(statusDirs.map(s=>[s,[]]));
   const plans=[]; const summary=[];
   for(const w of works) {
    if(!idPattern.test(w.id))throw Error('Invalid persisted work ID');
    const s=this.engine.status(w.id),tasks=s.tasks,folder=bucket(s.state,tasks);
    const events=this.db.prepare('SELECT seq,task,type,detail,at FROM events WHERE work=? ORDER BY seq').all(w.id);
    const own=notes.filter(n=>n.work===w.id); groups[folder].push(w.id);
    plans.push(`## ${w.id}`,'',display(w.instruction),'',...tasks.map(t=>`- ${display(t.id)} (${display(t.role)}): ${display(t.objective)} | depends on: ${JSON.parse(t.deps).map(display).join(', ')||'none'} | writer: ${Boolean(t.writer)}`),'');
    summary.push(`- [${w.id}](agent-runs/tracker/${w.id}.md): ${folder} (scheduler: ${s.state}); ${tasks.filter(t=>t.state==='passed').length}/${tasks.length} tasks reported passed`);
    files.set(`work/agent-runs/tracker/${w.id}.md`,header(w.id,[`Status: ${folder} (scheduler: ${s.state})`,`Created: ${display(w.created)}`,'','## Request','',display(w.instruction),'','## Tasks','',...tasks.map(t=>`- ${display(t.id)} (${display(t.role)}): ${display(t.state)}; attempts: ${t.attempts}; objective: ${display(t.objective)}; evidence: ${display(t.evidence??'not recorded')}`),'','## Workflow audit','',...events.map(e=>`- #${e.seq} ${display(e.at)} ${display(e.type)} ${display(e.task)}: ${display(e.detail)}`),'','## Recorded notes','',...own.map(noteLine),'','Scheduler status reflects reported evidence, not independent execution or shipping approval.']));
   }
   files.set('work/PLAN.md',header('Work plans',plans.length?plans:['No work registered.']));
   files.set('work/SUMMARY.md',header('Work summary',[...statusDirs.map(s=>`- ${s}: ${groups[s].length}`),'',...summary,'','Completed means scheduler-verified from submitted task evidence; not independently tested or shipped by this tracker.']));
   files.set('work/MEMORY.md',header('Curated project memory',notes.filter(n=>n.kind==='memory'||n.kind==='decisions').map(noteLine)));
   files.set('work/TEMPLATE.md',header('Work record template',['- Work ID: assigned by workflow create','- Original request: sanitized','- Tasks: ID, role, objective, deps, writer','- Acceptance criteria: include in objectives','- Evidence: observed checks and outcomes','- Notes: bugs, changes, decisions, tests, handoffs, approvals (records only)','- Final status: generated from SQLite']));
   for(const s of statusDirs)files.set(`work/${s}/INDEX.md`,header(s,groups[s].map(workLink)));
   // Optional Phase 04 tables: keep older/manual work databases compatible.
   const communication=this.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='agent_messages'").get()?this.db.prepare(`SELECT m.*,r.recipient_attempt,r.offered_at,r.response_at FROM agent_messages m LEFT JOIN agent_receipts r ON r.message=m.id ORDER BY m.rowid,r.recipient_attempt`).all():[];
   for(const kind of categories){
    const lines=notes.filter(n=>n.kind===kind).map(noteLine);
    if(kind==='handoffs'&&communication.length)lines.push('','## Scheduler message history','',...communication.map(m=>`- ${display(m.work)} | ${display(m.id)} | ${display(m.sender)} (attempt ${m.sender_attempt}) → ${display(m.recipient)} | published ${display(m.at)}${m.recipient_attempt===null?' | not offered':` | recipient attempt ${m.recipient_attempt}; offered ${display(m.offered_at)}; response ${display(m.response_at??'not recorded')}`}`),'','Offered means prepared for the recipient attempt, not proof of delivery or reading.');
    files.set(`work/${kind}/INDEX.md`,header(kind,lines));
   }
   files.set('work/agent-runs/INDEX.md',header('Agent run reports',works.map(w=>`- [${w.id}](tracker/${w.id}.md)`)));
   // Refuse all collisions before writing any files. Do not delete legacy or user files.
   for(const rel of files.keys())verifyOwned(safeFile(this.root,rel));
   for(const [rel,body] of files)writeManaged(this.root,rel,body);
   return {works:works.length,notes:notes.length,files:files.size,statusCounts:Object.fromEntries(statusDirs.map(s=>[s,groups[s].length]))};
  });
 }
 reportPath(work) { if(!idPattern.test(work))throw Error('Invalid work ID'); return safeFile(this.root,`work/agent-runs/tracker/${work}.md`); }
}
