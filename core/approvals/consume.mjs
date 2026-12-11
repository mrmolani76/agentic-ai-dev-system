import {randomUUID} from 'node:crypto';
import {isDeliveryOperation} from './policy.mjs';
import {assertBinding,BOUND_OPERATIONS} from './binding.mjs';

export class ApprovalConsume {
  constructor(engine, config = {}) {
    this.engine = engine;
    this.db = engine.db;
    this.config = config;
  }

  /** Atomically consume a one-time approved request. */
  consume(requestId, operation, expected=null) {
    return this.engine.tx(() => {
      const req = this.db.prepare('SELECT * FROM approval_requests WHERE id=?').get(requestId);
      if (!req) throw Error('Unknown approval');
      if (req.operation !== operation) throw Error('Operation mismatch');
      if (req.status !== 'approved') throw Error('Approval not approved');
      if (req.expires_at && req.expires_at <= new Date().toISOString()) throw Error('Approval expired');
      const prior = this.db.prepare('SELECT 1 FROM approval_consumptions WHERE request=?').get(requestId);
      if (prior) throw Error('Approval already consumed');
      if (isDeliveryOperation(operation) && this.config.githubShipping !== true) {
        throw Error('Delivery operations disabled by policy (githubShipping=false)');
      }
      if(BOUND_OPERATIONS.has(operation)&&!expected)throw Error('Consume shipping approval only through its matching delivery controller');
      assertBinding(this.engine,req,expected);
      const id = randomUUID();
      this.db.prepare('INSERT INTO approval_consumptions VALUES(?,?,?,?,?)')
        .run(id, requestId, operation, new Date().toISOString(), 'reserved');
      this.db.prepare('UPDATE approval_requests SET status=? WHERE id=?').run('consumed', requestId);
      this.engine.event(req.work, null, 'approval-consumed', {requestId, consumptionId: id, operation});
      return {consumptionId: id, requestId, operation, scopeDigest: req.scope_digest, head: req.head,evidenceDigest:req.evidence_digest};
    });
  }
}
