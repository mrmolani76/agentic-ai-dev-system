import {createHash, randomUUID} from 'node:crypto';
import {assertOperation} from './policy.mjs';
import {assertBinding,BOUND_OPERATIONS} from './binding.mjs';

const digest = s => createHash('sha256').update(String(s)).digest('hex');
const now = () => new Date().toISOString();

export class ApprovalRequests {
  constructor(engine) {
    this.engine = engine;
    this.db = engine.db;
  }

  request(work, {operation, scopeDigest, head = null, evidenceDigest = null, expiresInMs = 3600000, detail = {}} = {}) {
    assertOperation(operation);
    if(!Number.isSafeInteger(expiresInMs)||expiresInMs<1000||expiresInMs>86400000)throw Error('Approval expiry must be 1 second to 24 hours');
    if(BOUND_OPERATIONS.has(operation)&&!(/^[a-f0-9]{64}$/.test(scopeDigest??'')))throw Error('Exact SHA-256 scope required');
    if (typeof scopeDigest !== 'string' || !/^[a-f0-9]{64}$/.test(scopeDigest)) {
      // allow non-hex digests from JSON.stringify hashes
      if (typeof scopeDigest !== 'string' || !scopeDigest.trim()) throw Error('scopeDigest required');
      scopeDigest = digest(scopeDigest);
    }
    if (!this.db.prepare('SELECT 1 FROM works WHERE id=?').get(work)) throw Error('Unknown work');
    const id = randomUUID();
    const created = now();
    const expires = new Date(Date.now() + expiresInMs).toISOString();
    this.engine.tx(() => {
      assertBinding(this.engine,{work,operation,scope_digest:scopeDigest,head,evidence_digest:evidenceDigest,detail});
      this.db.prepare(
        'INSERT INTO approval_requests(id,work,operation,scope_digest,head,evidence_digest,status,created_at,expires_at,detail) VALUES(?,?,?,?,?,?,?,?,?,?)'
      ).run(id, work, operation, scopeDigest, head, evidenceDigest, 'pending', created, expires, JSON.stringify(detail));
      this.engine.event(work, null, 'approval-requested', {id, operation, scopeDigest});
    });
    return {id, work, operation, status: 'pending', expiresAt: expires};
  }

  get(id) {
    const row = this.db.prepare('SELECT * FROM approval_requests WHERE id=?').get(id);
    if (!row) throw Error('Unknown approval');
    return {...row, detail: row.detail ? JSON.parse(row.detail) : {}};
  }

  list(work) {
    return this.db.prepare('SELECT * FROM approval_requests WHERE work=? ORDER BY created_at').all(work);
  }
}
