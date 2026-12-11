import {randomUUID} from 'node:crypto';
import {PathLocks} from './locks.mjs';
import {WorkspaceManager} from './workspace.mjs';

/**
 * Bounded concurrent scheduler for independent ready tasks.
 * Default capacity remains 1 writer; parallel writers require isolation confirmation
 * and config.maxConcurrentWriters > 1 after rulebook allows it.
 */
export class ParallelScheduler {
  constructor(engine, config) {
    this.engine = engine;
    this.config = config;
    this.locks = new PathLocks(engine);
    this.workspaces = new WorkspaceManager(engine);
  }

  maxWriters() {
    const n = this.config.maxConcurrentWriters;
    if (!Number.isInteger(n) || n < 1 || n > 2) throw Error('maxConcurrentWriters must be 1 or 2');
    return n;
  }

  maxAgents() {
    const n = this.config.maxConcurrentAgents ?? this.maxWriters();
    if (!Number.isInteger(n) || n < 1 || n > 4) throw Error('maxConcurrentAgents must be 1–4');
    return n;
  }

  /**
   * Select a batch of ready non-overlapping tasks without claiming yet.
   * Writers only overlap when maxWriters > 1 and scopes are disjoint.
   */
  proposeBatch(work, plan, {confirmedIsolated = false} = {}) {
    if (confirmedIsolated !== true) throw Error('Explicit isolated development checkout confirmation required');
    const maxW = this.maxWriters();
    const maxA = this.maxAgents();
    const state = this.engine.status(work);
    if (['verified', 'blocked', 'cancelled'].includes(state.state)) return {work, state: state.state, tasks: []};
    if (state.tasks.some(t => t.state === 'running')) return {work, state: 'recovery-required', tasks: []};

    const byId = new Map(state.tasks.map(t => [t.id, t]));
    const planById = new Map(plan.tasks.map(t => [t.id, t]));
    const ready = [];
    for (const t of state.tasks) {
      if (t.state !== 'pending') continue;
      const deps = JSON.parse(t.deps);
      if (!deps.every(d => byId.get(d)?.state === 'passed')) continue;
      const p = planById.get(t.id);
      if (!p) continue;
      ready.push({...t, writer: Boolean(t.writer), allowedPaths: p.allowedPaths ?? []});
    }

    const selected = [];
    let writers = 0;
    const reservedPaths = [];
    // Readers and writers use separate waves, so final gates never observe
    // a pre-integration revision. Case aliases are conservatively conflicting.
    const writerWave = Boolean(ready[0]?.writer);
    const fold = p => p.toLowerCase();
    for (const t of ready) {
      if (selected.length >= maxA) break;
      if (t.writer !== writerWave) continue;
      if (t.writer) {
        if (writers >= maxW) continue;
        const paths=t.allowedPaths.map(fold);
        if (paths.some(p => reservedPaths.some(r => p === r || p.startsWith(r + '/') || r.startsWith(p + '/')))) continue;
        reservedPaths.push(...paths);
        writers++;
      }
      selected.push({id: t.id, role: t.role, writer: t.writer, allowedPaths: t.allowedPaths});
    }

    const batchId = randomUUID();
    this.engine.tx(() => {
      this.engine.db.prepare(
        'INSERT INTO parallel_batches(id,work,created_at,capacity,state,detail) VALUES(?,?,?,?,?,?)'
      ).run(batchId, work, new Date().toISOString(), maxA, 'proposed', JSON.stringify({tasks: selected.map(s => s.id), maxWriters: maxW}));
      this.engine.event(work, null, 'parallel-batch-proposed', {batchId, tasks: selected.map(s => s.id)});
    });
    return {work, batchId, state: 'proposed', tasks: selected, maxWriters: maxW, maxAgents: maxA};
  }

  reserveLocksAndWorkspace(work, task, attempt, paths) {
    this.locks.acquire(work, task, attempt, paths, 'write');
    return this.workspaces.reserve(work, task, attempt);
  }
}
