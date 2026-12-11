import {createHash, randomUUID} from 'node:crypto';
import fs from 'node:fs';

export class EvidenceStore {
  constructor(engine) {
    this.engine = engine;
    this.db = engine.db;
  }

  attach(runId, filePath) {
    if (!fs.existsSync(filePath) || fs.lstatSync(filePath).isSymbolicLink()) throw Error('Unsafe evidence path');
    const data = fs.readFileSync(filePath);
    if (data.length > 2 * 1024 * 1024) throw Error('Evidence artifact too large');
    const digest = createHash('sha256').update(data).digest('hex');
    const id = randomUUID();
    this.db.prepare('INSERT INTO evidence_artifacts VALUES(?,?,?,?,?)').run(id, runId, filePath, digest, new Date().toISOString());
    return {id, digest};
  }

  forWork(work) {
    return this.db.prepare(
      `SELECT r.*, GROUP_CONCAT(a.digest) AS artifacts
       FROM check_runs r LEFT JOIN evidence_artifacts a ON a.run=r.id
       WHERE r.work=? GROUP BY r.id ORDER BY r.started_at`
    ).all(work);
  }
}
