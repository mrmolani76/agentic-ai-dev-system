import {createHash, randomUUID} from 'node:crypto';

const digest = obj => createHash('sha256').update(JSON.stringify(obj)).digest('hex');

/** Serial integration of scoped worker patches against expected base. */
export class Integrator {
  constructor(engine) {
    this.engine = engine;
    this.db = engine.db;
  }

  record(work, {batch = null, task = null, attempt = null, kind, payload = {}}) {
    const id = randomUUID();
    const d = digest(payload);
    this.engine.tx(() => {
      this.db.prepare(
        'INSERT INTO integration_journal(id,work,batch,task,attempt,kind,digest,at,detail) VALUES(?,?,?,?,?,?,?,?,?)'
      ).run(id, work, batch, task, attempt, kind, d, new Date().toISOString(), JSON.stringify(payload));
      this.engine.event(work, task, 'integration-' + kind, {id, batch, attempt, digest: d});
    });
    return {id, digest: d};
  }

  /**
   * Validate disjoint scoped changes can integrate. Does not mutate user files;
   * returns pass/block for the controller to apply.
   */
  validate(work, patches, expectedBaseDigest) {
    const paths = new Map();
    for (const patch of patches) {
      if (patch.baseDigest !== expectedBaseDigest) {
        return {ok: false, reason: 'Stale base digest for task ' + patch.task};
      }
      for (const p of patch.changedFiles ?? []) {
        if (paths.has(p)) return {ok: false, reason: `Overlapping path ${p}`};
        paths.set(p, patch.task);
      }
    }
    const result = this.record(work, {
      kind: 'validated',
      payload: {expectedBaseDigest, tasks: patches.map(p => p.task), paths: [...paths.keys()].sort()},
    });
    return {ok: true, ...result, paths: [...paths.keys()].sort()};
  }

  journal(work) {
    return this.db.prepare('SELECT * FROM integration_journal WHERE work=? ORDER BY at,id').all(work);
  }
}
