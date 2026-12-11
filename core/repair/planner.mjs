import {randomUUID} from 'node:crypto';
import {createHash} from 'node:crypto';
import {classifyFailure} from './classifier.mjs';

const fingerprint = obj => createHash('sha256').update(JSON.stringify(obj)).digest('hex');

export class RepairPlanner {
  constructor(engine, {maxRetries = 3} = {}) {
    this.engine = engine;
    this.db = engine.db;
    this.maxRetries = maxRetries;
  }

  propose(work) {
    const status = this.engine.status(work);
    if(status.state==='cancelled')return {work,proposals:[],note:'Work cancelled by operator'};
    const failed = status.tasks.filter(t => ['failed', 'blocked'].includes(t.state));
    if (!failed.length) return {work, proposals: [], note: 'No failed or blocked tasks'};
    const proposals = [];
    for (const task of failed) {
      let evidence = {};
      try { evidence = task.evidence ? JSON.parse(task.evidence) : {}; } catch { evidence = {raw: task.evidence}; }
      const classification = classifyFailure({
        status: task.state,
        findings: evidence.findings ?? [],
        blockers: evidence.blockers ?? [],
        summary: evidence.summary ?? '',
        role: task.role,
      });
      const fp = fingerprint({task: task.id, state: task.state, evidence: task.evidence, attempts: task.attempts});
      proposals.push({
        taskId: task.id,
        role: task.role,
        writer: Boolean(task.writer),
        classification,
        fingerprint: fp,
        allowed: task.state==='failed' && ['tester','reviewer'].includes(task.role) && classification.autoRepairEligible && !task.writer,
        reason: task.writer
          ? 'Writers are never blindly auto-retried'
          : classification.requiresOperator
            ? 'Requires operator escalation'
            : 'Eligible for scoped debugger repair',
      });
    }
    return {work, proposals, maxRetries: this.maxRetries};
  }

  openCycle(work, proposal) {
    if (!proposal.allowed) throw Error('Repair not allowed for this failure');
    const used = this.db.prepare('SELECT COALESCE(SUM(attempts),0) AS n FROM repair_cycles WHERE work=?').get(work).n;
    if (used >= this.maxRetries) throw Error('Repair retry budget exhausted');
    const id = randomUUID();
    this.engine.tx(() => {
      if(this.engine.cancellation(work))throw Error('Work cancelled by operator');
      this.db.prepare(
        'INSERT INTO repair_cycles(id,work,failing_task,category,state,attempts,created_at,detail) VALUES(?,?,?,?,?,?,?,?)'
      ).run(id, work, proposal.taskId, proposal.classification.category, 'proposed', 0, new Date().toISOString(), JSON.stringify(proposal));
      this.engine.event(work, proposal.taskId, 'repair-proposed', {cycleId: id, category: proposal.classification.category});
    });
    return {cycleId: id, ...proposal};
  }
}
