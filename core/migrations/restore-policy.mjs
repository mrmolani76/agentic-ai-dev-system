// Conservative recovery: never merge or roll back external-action ledgers.
const ledgers=['approval_requests','approval_decisions','approval_consumptions','delivery_intents','delivery_attempts','remote_checks','notification_preferences','notification_outbox','notification_attempts'];
const active=[
  ['controller_guard','1'],['path_locks','1'],['task_leases','1'],
  ['tasks',"state='running'"],['parallel_batches',"state IN ('preparing','running','integrating','recovery-required')"],
  ['worker_attempts',"state IN ('running','reserved','preparing','recovery-required')"],
  ['repair_cycles',"state='running'"],['repair_attempts',"state='running'"],['verification_sessions',"state='running'"],
  ['delivery_intents',"status IN ('executing','uncertain')"],['delivery_attempts',"outcome IN ('running','uncertain')"],
  ['approval_consumptions',"outcome IN ('reserved','uncertain')"],['notification_outbox',"state IN ('sending','uncertain')"],
  ['notification_attempts',"outcome IN ('sending','uncertain')"]
];
function rows(db,table){return db.prepare(`SELECT * FROM ${table} ORDER BY id`).all();}
export function assertRestoreReady(live,backup){
  for(const db of [live,backup]){
    if(Object.values(db.prepare('PRAGMA journal_mode').get())[0]!=='delete')throw Error('DELETE journal mode required; reconcile SQLite sidecars first');
    const history=db.prepare('SELECT version,name FROM schema_migrations ORDER BY version').all();
    if(JSON.stringify(history)!==JSON.stringify([{version:1,name:'additive-baseline'},{version:2,name:'phase-16-recovery'}]))throw Error('Restore requires current supported schema');
    for(const [table,where] of active)if(db.prepare(`SELECT 1 FROM ${table} WHERE ${where} LIMIT 1`).get())throw Error('Active or uncertain recovery state: '+table);
  }
  for(const table of ledgers){
    // Exact records, not merely counts or timestamps. Unknown schema fails closed.
    if(JSON.stringify(rows(live,table))!==JSON.stringify(rows(backup,table)))throw Error('External-action history differs: '+table+'; manual reconciliation required');
  }
}
export function quarantineRestoredWork(db,restoreId){
  const now=new Date().toISOString(),reason='Restored history is read-only for execution; create newly reviewed work';
  db.exec('BEGIN IMMEDIATE');try{
    db.prepare('INSERT OR IGNORE INTO work_cancellations(work,reason,at) SELECT id,?,? FROM works').run(reason,now);
    db.exec("UPDATE approval_requests SET status='revoked' WHERE status IN ('pending','approved'); UPDATE notification_outbox SET state='suppressed' WHERE state='queued'; UPDATE notification_preferences SET enabled=0; UPDATE delivery_intents SET status='restore-invalidated' WHERE status='proposed';");
    db.prepare("INSERT INTO events(work,task,type,detail,at) SELECT id,NULL,'database-restore-quarantined',?,? FROM works").run(JSON.stringify({restoreId,reason}),now);
    db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
}
