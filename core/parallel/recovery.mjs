import {PathLocks} from './locks.mjs';
import {WorkspaceManager} from './workspace.mjs';
import {Integrator} from './integrator.mjs';

/** Crash/interrupt recovery for parallel worker attempts. */
export class ParallelRecovery {
  constructor(engine) {
    this.engine = engine;
    this.locks = new PathLocks(engine);
    this.workspaces = new WorkspaceManager(engine);
    this.integrator = new Integrator(engine);
  }

  status(work) {
    const workers = this.workspaces.list(work);
    const locks = this.locks.list(work);
    const journal = this.integrator.journal(work);
    const running = this.engine.status(work).tasks.filter(t => t.state === 'running');
    return {
      work,
      runningTasks: running.map(t => t.id),
      workers,
      locks,
      journalCount: journal.length,
      batches: this.engine.db.prepare('SELECT * FROM parallel_batches WHERE work=? ORDER BY created_at').all(work),
      recoveryRequired: running.length > 0 || workers.some(w => ['reserved', 'running'].includes(w.state)) || Boolean(this.engine.db.prepare("SELECT 1 FROM parallel_batches WHERE work=? AND state IN ('preparing','running','integrating','recovery-required') LIMIT 1").get(work)),
    };
  }

  recover(work, taskId, {confirmedStopped = false} = {}) {
    if (confirmedStopped !== true) throw Error('Confirm all worker processes stopped before recovery');
    const row = this.engine.db.prepare(
      "SELECT * FROM tasks WHERE work=? AND id=? AND state='running'"
    ).get(work, taskId);
    if (!row) throw Error('No interrupted claim for task');
    const attempt = row.attempts;
    if(!this.engine.db.prepare("SELECT 1 FROM parallel_batches WHERE work=? AND state IN ('preparing','running','integrating','recovery-required') LIMIT 1").get(work))throw Error('No active parallel batch for recovery');
    // Keep the batch guard active during operator reconciliation.
    this.engine.db.prepare("UPDATE parallel_batches SET state='recovery-required' WHERE work=? AND state IN ('preparing','running','integrating')").run(work);
    this.locks.release(work, taskId, attempt);
    const worker=this.engine.db.prepare('SELECT * FROM worker_attempts WHERE work=? AND task=? AND attempt=?').get(work,taskId,attempt);
    if(worker)this.workspaces.seal(work, taskId, attempt, 'quarantined', {reason: 'operator-recovery'});
    this.integrator.record(work, {
      task: taskId,
      attempt,
      kind: 'quarantine',
      payload: {reason: 'operator confirmed stopped'},
    });
    return {work, task: taskId, attempt, state: 'quarantined'};
  }

  reconcile(work, {confirmedStoppedAndReviewed=false}={}) {
    if(confirmedStoppedAndReviewed!==true)throw Error('Confirm all workers stopped and inspect source, journal and backups');
    return this.engine.tx(()=>{
      if(this.engine.db.prepare("SELECT 1 FROM tasks WHERE state='running' LIMIT 1").get())throw Error('Recover all running claims first');
      if(this.engine.db.prepare('SELECT 1 FROM path_locks LIMIT 1').get())throw Error('Outstanding path locks require review');
      const result=this.engine.db.prepare("UPDATE parallel_batches SET state='reconciled' WHERE work=? AND state IN ('preparing','running','integrating','recovery-required')").run(work);
      if(!result.changes)throw Error('No interrupted batch to reconcile');
      this.engine.event(work,null,'parallel-reconciled',{batches:result.changes,operatorConfirmed:true});
      return {work,state:'reconciled',batches:result.changes};
    });
  }

  cleanup(work, options) {
    if(this.engine.db.prepare("SELECT 1 FROM tasks WHERE state='running' LIMIT 1").get())throw Error('Cleanup refused while project claims are active');
    if(this.engine.db.prepare("SELECT 1 FROM parallel_batches WHERE work=? AND state IN ('preparing','running','integrating','recovery-required') LIMIT 1").get())throw Error('Cleanup refused for unresolved batch; retain recovery evidence');
    return this.workspaces.cleanup(work, options);
  }
}
