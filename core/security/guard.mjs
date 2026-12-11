import {randomUUID} from 'node:crypto';
// Persistent exclusive controller guard: interruption never silently releases it.
export function acquireGuard(engine,kind,work){
  return engine.tx(()=>{
    const db=engine.db;
    if(db.prepare('SELECT 1 FROM controller_guard').get()||db.prepare("SELECT 1 FROM tasks WHERE state='running' LIMIT 1").get()||db.prepare("SELECT 1 FROM parallel_batches WHERE state IN ('preparing','running','integrating','recovery-required') LIMIT 1").get()||db.prepare("SELECT 1 FROM repair_attempts WHERE state='running' LIMIT 1").get()||db.prepare('SELECT 1 FROM path_locks LIMIT 1').get())throw Error('Project has active or uncertain operations');
    const id=randomUUID();db.prepare('INSERT INTO controller_guard VALUES(1,?,?,?,?)').run(id,kind,work,new Date().toISOString());return id;
  });
}
export function releaseGuard(engine,id){if(engine.db.prepare('DELETE FROM controller_guard WHERE id=?').run(id).changes!==1)throw Error('Controller guard lost');}
export function reconcileGuard(engine,id,confirmed){
  if(confirmed!==true)throw Error('Confirm all processes stopped and inspect retained state and remote outcomes');
  const row=engine.db.prepare('SELECT * FROM controller_guard WHERE id=?').get(id);if(!row)throw Error('Unknown guard');
  engine.tx(()=>{engine.event(row.work,null,'operator-controller-reconciled',{kind:row.kind,id});releaseGuard(engine,id)});return {state:'operator-reconciled',id};
}
