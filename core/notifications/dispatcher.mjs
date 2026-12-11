import {randomUUID} from 'node:crypto';
import {createTransport} from './transport.mjs';

export class NotificationDispatcher {
  constructor(engine, config = {}) {
    this.engine = engine;
    this.db = engine.db;
    this.config = config;
    this.transport = createTransport(config);
  }

  async dispatch({dryRun = true} = {}) {
    const queued = this.db.prepare("SELECT * FROM notification_outbox WHERE state='queued' ORDER BY created_at").all();
    const results = [];
    for (const row of queued) {
      const payload = JSON.parse(row.payload);
      if (dryRun) {
        results.push({id: row.id, outcome: 'dry-run', preview: payload.body?.slice(0, 200)});
        continue;
      }
      try {
        const res = await this.transport.send({
          to: row.recipient_ref,
          subject: `[aid] ${row.event_type} ${row.work ?? ''}`.trim(),
          body: payload.body,
        });
        this.db.prepare('UPDATE notification_outbox SET state=? WHERE id=?').run('sent', row.id);
        this.db.prepare('INSERT INTO notification_attempts VALUES(?,?,?,?,?)')
          .run(randomUUID(), row.id, new Date().toISOString(), 'sent', JSON.stringify(res));
        results.push({id: row.id, outcome: 'sent'});
      } catch (err) {
        this.db.prepare('UPDATE notification_outbox SET state=? WHERE id=?').run('retry', row.id);
        this.db.prepare('INSERT INTO notification_attempts VALUES(?,?,?,?,?)')
          .run(randomUUID(), row.id, new Date().toISOString(), 'failed', String(err.message));
        results.push({id: row.id, outcome: 'failed', error: err.message});
      }
    }
    return {dryRun, processed: results.length, results};
  }
}
