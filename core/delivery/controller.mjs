import {createHash, randomUUID} from 'node:crypto';
import {gitPreflight} from './preflight.mjs';
import {assertMainOnly} from './git.mjs';
import {GitHubDelivery} from './github.mjs';
import {RemoteChecks} from './ci.mjs';
import {ApprovalConsume} from '../approvals/consume.mjs';

export class DeliveryController {
  constructor(engine, config = {}) {
    this.engine = engine;
    this.db = engine.db;
    this.config = config;
    this.github = new GitHubDelivery(config);
    this.ci = new RemoteChecks(engine);
    this.consume = new ApprovalConsume(engine, config);
  }

  prepare(work, {branch = 'main'} = {}) {
    assertMainOnly(branch);
    const preflight = gitPreflight(this.engine.root, {branch});
    const diffDigest = createHash('sha256').update(JSON.stringify(preflight.porcelain)).digest('hex');
    const id = randomUUID();
    this.engine.tx(() => {
      this.db.prepare(
        'INSERT INTO delivery_intents(id,work,branch,expected_head,diff_digest,status,created_at,detail) VALUES(?,?,?,?,?,?,?,?)'
      ).run(id, work, branch, preflight.head, diffDigest, 'proposed', new Date().toISOString(), JSON.stringify({preflight}));
      this.engine.event(work, null, 'delivery-prepared', {id, head: preflight.head});
    });
    return {id, work, branch, status: 'proposed', preflight, diffDigest};
  }

  inspect(id) {
    const intent = this.db.prepare('SELECT * FROM delivery_intents WHERE id=?').get(id);
    if (!intent) throw Error('Unknown delivery intent');
    return {
      ...intent,
      detail: intent.detail ? JSON.parse(intent.detail) : {},
      attempts: this.db.prepare('SELECT * FROM delivery_attempts WHERE intent=? ORDER BY at').all(id),
      remoteChecks: this.ci.list(id),
    };
  }

  status(id) {
    return this.inspect(id);
  }

  execute(id, {approvalId} = {}) {
    if (this.config.githubShipping !== true) {
      throw Error('Delivery execute refused: githubShipping disabled');
    }
    if (!approvalId) throw Error('approval ID required');
    const intent = this.inspect(id);
    const consumed = this.consume.consume(approvalId, 'delivery-execute');
    const attemptId = randomUUID();
    this.db.prepare('INSERT INTO delivery_attempts VALUES(?,?,?,?,?,?)')
      .run(attemptId, id, approvalId, new Date().toISOString(), 'blocked', JSON.stringify({
        reason: 'Live push not performed in this preview; reconcile manually with consumed approval',
        consumed,
        expectedHead: intent.expected_head,
      }));
    this.db.prepare('UPDATE delivery_intents SET status=? WHERE id=?').run('blocked-no-live-push', id);
    return {
      id,
      attemptId,
      status: 'blocked-no-live-push',
      note: 'Policy allows execute path only when githubShipping=true; live push still requires separate operator tooling in this preview.',
    };
  }
}
