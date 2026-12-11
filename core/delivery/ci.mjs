import {randomUUID} from 'node:crypto';

/** Record remote CI check status for an exact commit — no polling daemon. */
export class RemoteChecks {
  constructor(engine) {
    this.engine = engine;
    this.db = engine.db;
  }

  record(intentId, {commitSha, name, status, detail = {}}) {
    if (!['pending', 'passed', 'failed', 'missing'].includes(status)) throw Error('Invalid CI status');
    const id = randomUUID();
    this.db.prepare('INSERT INTO remote_checks VALUES(?,?,?,?,?,?,?)')
      .run(id, intentId, commitSha, name, status, new Date().toISOString(), JSON.stringify(detail));
    return {id, status};
  }

  list(intentId) {
    return this.db.prepare('SELECT * FROM remote_checks WHERE intent=? ORDER BY at').all(intentId);
  }
}
