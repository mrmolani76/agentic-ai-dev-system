import {randomUUID} from 'node:crypto';
import {evaluateGates} from './gates.mjs';
import {EvidenceStore} from './evidence.mjs';
import {CheckRegistry} from './registry.mjs';

export class VerificationReport {
  constructor(engine) {
    this.engine = engine;
    this.db = engine.db;
    this.evidence = new EvidenceStore(engine);
    this.registry = new CheckRegistry(engine);
  }

  plan(work) {
    return {work, checks: this.registry.list(work)};
  }

  snapshot(work, digest, detail = {}) {
    const id = randomUUID();
    this.db.prepare('INSERT INTO verification_snapshots VALUES(?,?,?,?,?)')
      .run(id, work, digest, new Date().toISOString(), JSON.stringify(detail));
    return {id, digest};
  }

  report(work) {
    const runs = this.evidence.forWork(work);
    const gates = evaluateGates(this.engine, work, runs);
    const snapshots = this.db.prepare('SELECT * FROM verification_snapshots WHERE work=? ORDER BY at').all(work);
    return {work, runs, gates, snapshots, generatedAt: new Date().toISOString()};
  }
}
