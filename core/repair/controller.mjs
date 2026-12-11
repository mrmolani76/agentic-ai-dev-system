import {randomUUID} from 'node:crypto';
import {RepairPlanner} from './planner.mjs';
import {RepairHistory} from './history.mjs';

/** Bounded repair controller — does not launch agents itself; records authorized cycles. */
export class RepairController {
  constructor(engine, config = {}) {
    this.engine = engine;
    this.db = engine.db;
    this.maxRetries = config.maxRetries ?? 3;
    this.planner = new RepairPlanner(engine, {maxRetries: this.maxRetries});
    this.history = new RepairHistory(engine);
  }

  status(work) {
    const cycles = this.history.cycles(work);
    return {
      work,
      cycles: cycles.map(c => ({...c, attemptsDetail: this.history.attempts(c.id)})),
      totalAttempts: this.history.totalAttempts(work),
      budgetRemaining: Math.max(0, this.maxRetries - this.history.totalAttempts(work)),
    };
  }

  reconcile(work) {
    // Explicit CLI attestation is required. Never clear an active worker or
    // parallel batch here; those must be recovered through execution first.
    return this.engine.tx(()=>{
      if(this.db.prepare("SELECT 1 FROM tasks WHERE state='running' LIMIT 1").get()||this.db.prepare("SELECT 1 FROM parallel_batches WHERE state IN ('preparing','running','integrating','recovery-required') LIMIT 1").get()||this.db.prepare('SELECT 1 FROM path_locks LIMIT 1').get())throw Error('Resolve active execution claims, batches and locks first');
      const cycles=this.db.prepare("SELECT id FROM repair_cycles WHERE work=? AND state='running' AND category='automatic'").all(work);
      if(!cycles.length)throw Error('No interrupted automatic repair');
      for(const c of cycles){
        this.db.prepare("UPDATE repair_attempts SET state='operator-blocked' WHERE cycle=? AND state='running'").run(c.id);
        this.db.prepare("UPDATE repair_cycles SET state='operator-blocked' WHERE id=?").run(c.id);
        this.engine.event(work,null,'automatic-repair-reconciled',{cycleId:c.id,outcome:'operator-blocked'});
      }
      return {work,state:'blocked',note:'Original and child history retained; no automatic resume or retry'};
    });
  }

  propose(work) {
    return this.planner.propose(work);
  }

  run(work, {confirmIsolated = false, cycleId = null} = {}) {
    if (confirmIsolated !== true) throw Error('repair run requires --confirm-isolated');
    if(this.engine.cancellation(work))throw Error('Work cancelled by operator');
    if(this.db.prepare("SELECT 1 FROM repair_cycles WHERE work=? AND category='automatic'").get(work)||this.db.prepare('SELECT 1 FROM repair_attempts WHERE repair_task=?').get(work))throw Error('Automatic repair history exists; use status or reconciliation');
    let proposal;
    if (cycleId) {
      const cycle = this.db.prepare('SELECT * FROM repair_cycles WHERE id=? AND work=?').get(cycleId, work);
      if (!cycle) throw Error('Unknown repair cycle');
      proposal = JSON.parse(cycle.detail);
      proposal.cycleId = cycle.id;
    } else {
      const plan = this.propose(work);
      const eligible = plan.proposals.find(p => p.allowed);
      if (!eligible) {
        return {
          work,
          state: 'blocked',
          note: 'No auto-eligible repair; escalate to operator',
          proposals: plan.proposals,
        };
      }
      proposal = this.planner.openCycle(work, eligible);
    }
    const used = this.history.totalAttempts(work);
    if (used >= this.maxRetries) throw Error('Repair retry budget exhausted');
    const attempt = used + 1;
    const attemptId = randomUUID();
    this.engine.tx(() => {
      if(this.engine.cancellation(work))throw Error('Work cancelled by operator');
      this.db.prepare(
        'INSERT INTO repair_attempts(id,cycle,attempt,repair_task,fingerprint,state,at,detail) VALUES(?,?,?,?,?,?,?,?)'
      ).run(attemptId, proposal.cycleId, attempt, null, proposal.fingerprint, 'authorized', new Date().toISOString(), JSON.stringify({note: 'Repair authorized within prior scope; launch debugger via fresh reviewed plan'}));
      this.db.prepare('UPDATE repair_cycles SET attempts=attempts+1, state=? WHERE id=?').run('running', proposal.cycleId);
      this.db.prepare(
        'INSERT INTO check_invalidations(id,work,check_id,snapshot_digest,reason,at) VALUES(?,?,?,?,?,?)'
      ).run(randomUUID(), work, null, null, 'repair-started:' + proposal.taskId, new Date().toISOString());
      this.engine.event(work, proposal.taskId, 'repair-authorized', {cycleId: proposal.cycleId, attemptId, attempt});
    });
    return {
      work,
      cycleId: proposal.cycleId,
      attemptId,
      attempt,
      state: 'authorized',
      nextSteps: [
        'Create a fresh reviewed execution plan scoped to the failing paths',
        'Assign debugger role only; do not widen scope or weaken tests',
        'Re-run independent gates after integration',
      ],
    };
  }
}
