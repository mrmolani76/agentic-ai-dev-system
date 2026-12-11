import {randomUUID} from 'node:crypto';

/** Trusted operator decisions only — agents cannot mint approvals. */
export class ApprovalReview {
  constructor(engine) {
    this.engine = engine;
    this.db = engine.db;
  }

  decide(requestId, decision, {actorRef = 'operator', note = ''} = {}) {
    if (!['approved', 'denied', 'revoked'].includes(decision)) throw Error('Invalid decision');
    return this.engine.tx(() => {
      const req = this.db.prepare('SELECT * FROM approval_requests WHERE id=?').get(requestId);
      if (!req) throw Error('Unknown approval');
      if (req.status !== 'pending' && decision !== 'revoked') throw Error('Approval not pending');
      if (req.expires_at && req.expires_at < new Date().toISOString() && decision === 'approved') {
        throw Error('Approval expired');
      }
      const status = decision === 'approved' ? 'approved' : decision === 'denied' ? 'denied' : 'revoked';
      this.db.prepare('UPDATE approval_requests SET status=? WHERE id=?').run(status, requestId);
      const id = randomUUID();
      this.db.prepare('INSERT INTO approval_decisions VALUES(?,?,?,?,?,?)')
        .run(id, requestId, decision, actorRef, new Date().toISOString(), note);
      this.engine.event(req.work, null, 'approval-' + decision, {requestId, decisionId: id});
      return {requestId, decision, status};
    });
  }
}
