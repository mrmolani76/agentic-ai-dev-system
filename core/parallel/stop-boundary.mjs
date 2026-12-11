/** Controller only: call after every worker has conclusively exited and the
 * original source snapshot has been rechecked. Serialize the decision against
 * WorkflowEngine.cancel's BEGIN IMMEDIATE transaction. No worker data becomes
 * dependency evidence on the cancelled path. */
export function settleBatchBoundary(engine,work,batch,workers){
  return engine.tx(()=>{
    const db=engine.db;
    const row=db.prepare("SELECT detail FROM parallel_batches WHERE id=? AND work=? AND state='running'").get(batch,work);
    if(!row||!workers.length||JSON.stringify(JSON.parse(row.detail).tasks)!==JSON.stringify(workers.map(w=>w.task.id)))throw Error('Batch ownership mismatch at stop boundary');
    if(!engine.cancellation(work)){
      // Once integration owns the boundary, cooperative stop must refuse until
      // integration/finalization ends. This includes invalid result handling.
      if(db.prepare("UPDATE parallel_batches SET state='integrating' WHERE id=? AND work=? AND state='running'").run(batch,work).changes!==1)throw Error('Batch transition failed');
      return false;
    }
    const at=new Date().toISOString(),reason='Operator stop requested; completed worker output quarantined without integration';
    for(const w of workers){
      const {id}=w.task,{attempt,token}=w.claim;
      if(db.prepare("UPDATE tasks SET state='blocked',token=NULL,evidence=? WHERE work=? AND id=? AND state='running' AND attempts=? AND token=?").run(reason,work,id,attempt,token).changes!==1)throw Error('Stop boundary claim mismatch');
      if(db.prepare('DELETE FROM task_leases WHERE work=? AND task=? AND attempt=? AND token=?').run(work,id,attempt,token).changes!==1)throw Error('Stop boundary lease mismatch');
      if(db.prepare("UPDATE worker_attempts SET state='quarantined',ended_at=?,detail=? WHERE work=? AND task=? AND attempt=? AND workspace_id=? AND state='running'").run(at,JSON.stringify({reason,dir:w.reservation.dir}),work,id,attempt,w.reservation.workspaceId).changes!==1)throw Error('Stop boundary worker mismatch');
      db.prepare('DELETE FROM path_locks WHERE work=? AND task=? AND attempt=?').run(work,id,attempt);
      engine.event(work,id,'worker-stop-quarantined',{batch,attempt,workspaceId:w.reservation.workspaceId});
    }
    if(db.prepare("SELECT 1 FROM tasks WHERE state='running' LIMIT 1").get()||db.prepare('SELECT 1 FROM path_locks LIMIT 1').get()||db.prepare("SELECT 1 FROM worker_attempts WHERE state IN ('reserved','running') LIMIT 1").get())throw Error('Outstanding claims or reservations at stop boundary');
    if(db.prepare("UPDATE parallel_batches SET state='cancelled' WHERE id=? AND work=? AND state='running'").run(batch,work).changes!==1)throw Error('Stop boundary batch transition failed');
    engine.event(work,null,'batch-stop-completed',{batch,workers:workers.map(w=>w.task.id),integrated:false});
    return true;
  });
}
