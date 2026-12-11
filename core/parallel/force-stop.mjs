import {randomUUID} from 'node:crypto';

// The stop request is addressed to the live controller's exact batch, never
// to a caller-supplied PID or container name. Cancellation and invalidation
// commit together before the owning controller is allowed to send a signal.
export function requestForceStop(engine,work,batch,reason,confirmed){
  if(process.platform!=='linux')throw Error('Active force-stop requires Linux');
  if(confirmed!==true||typeof batch!=='string'||!batch||typeof reason!=='string'||!reason.trim()||reason.length>500||/[\x00-\x1f\x7f]/.test(reason))throw Error('Explicit force-stop confirmation, batch and single-line reason required');
  return engine.tx(()=>{
    const db=engine.db;
    if(!db.prepare("SELECT 1 FROM parallel_batches WHERE id=? AND work=? AND state='running'").get(batch,work))throw Error('Exact running batch required');
    if(!db.prepare("SELECT 1 FROM tasks WHERE work=? AND state='running'").get(work))throw Error('No live claims in batch');
    const unsafe=["SELECT 1 FROM controller_guard", "SELECT 1 FROM parallel_batches WHERE state IN ('preparing','running','integrating','recovery-required') AND id<>?", "SELECT 1 FROM tasks WHERE state='running' AND work<>?", "SELECT 1 FROM repair_cycles WHERE state='running'", "SELECT 1 FROM repair_attempts WHERE state='running'", 'SELECT 1 FROM repair_attempts WHERE repair_task=?'];
    const params=[[],[batch],[work],[],[],[work]];
    if(unsafe.some((sql,i)=>db.prepare(sql+' LIMIT 1').get(...params[i])))throw Error('Active repair, unrelated work or uncertain controller requires review');
    const prior=engine.cancellation(work);
    if(prior&&prior.work!==work)throw Error('Inherited cancellation cannot be escalated');
    if(forceStopRequested(engine,work,batch))return {work,batch,state:'force-stop-requested',terminationConfirmed:false};
    const at=new Date().toISOString();
    if(!prior){
      db.prepare('INSERT INTO work_cancellations VALUES(?,?,?)').run(work,reason,at);
      db.prepare("UPDATE parallel_batches SET state='not-claimed' WHERE work=? AND state='proposed'").run(work);
      db.prepare('INSERT INTO check_invalidations VALUES(?,?,?,?,?,?)').run(randomUUID(),work,null,null,'operator-force-stop',at);
    }
    engine.event(work,null,'worker-force-stop-requested',{batch,reason,at});
    return {work,batch,state:'force-stop-requested',terminationConfirmed:false};
  });
}
export function forceStopRequested(engine,work,batch){
  const row=engine.db.prepare("SELECT detail FROM events WHERE work=? AND type='worker-force-stop-requested' ORDER BY seq DESC LIMIT 1").get(work);
  return Boolean(row&&JSON.parse(row.detail).batch===batch&&engine.cancellation(work));
}
// Poll only authoritative controller state. Never read worker-controlled files.
// Read errors stop local launchers and preserve the uncertain batch as well.
export function watchForceStop(engine,work,batch,{intervalMs=200}={}){
  const controller=new AbortController();
  const poll=()=>{if(!controller.signal.aborted){try{if(forceStopRequested(engine,work,batch))controller.abort();}catch{controller.abort();}}};
  poll();const timer=setInterval(poll,intervalMs);
  return {signal:controller.signal,poll,close:()=>clearInterval(timer)};
}
