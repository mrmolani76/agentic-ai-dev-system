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
      recoveryRequired: running.length > 0 || workers.some(w => ['reserved', 'running'].includes(w.state)),
    };
  }

  recover(work, taskId, {confirmedStopped = false} = {}) {
    if (confirmedStopped !== true) throw Error('Confirm all worker processes stopped before recovery');
    const row = this.engine.db.prepare(
      "SELECT * FROM tasks WHERE work=? AND id=? AND state='running'"
    ).get(work, taskId);
    if (!row) throw Error('No interrupted claim for task');
    const attempt = row.attempts;
    this.locks.release(work, taskId, attempt);
    this.workspaces.seal(work, taskId, attempt, 'quarantined', {reason: 'operator-recovery'});
    this.integrator.record(work, {
      task: taskId,
      attempt,
      kind: 'quarantine',
      payload: {reason: 'operator confirmed stopped'},
    });
    return {work, task: taskId, attempt, state: 'quarantined'};
  }

  cleanup(work, options) {
    return this.workspaces.cleanup(work, options);
  }
}
