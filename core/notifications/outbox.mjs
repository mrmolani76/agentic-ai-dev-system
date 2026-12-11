import {createHash, randomUUID} from 'node:crypto';
import {TEMPLATE_VERSION, renderPlain} from './templates.mjs';

const dedupe = parts => createHash('sha256').update(parts.join('|')).digest('hex');

export class NotificationOutbox {
  constructor(engine) {
    this.engine = engine;
    this.db = engine.db;
  }

  enqueue({work = null, eventType, recipientRef, status = '', summary = '', actionRequired = ''}) {
    if (typeof recipientRef !== 'string' || !recipientRef.includes('@') || /[\r\n]/.test(recipientRef)) {
      throw Error('Invalid recipient');
    }
    const pref = this.db.prepare('SELECT * FROM notification_preferences WHERE recipient_ref=? AND enabled=1').get(recipientRef);
    if (!pref) throw Error('Recipient not allowlisted/enabled');
    const events = JSON.parse(pref.events);
    if (!events.includes(eventType)) throw Error('Event type not enabled for recipient');
    const payload = {workId: work, eventType, status, summary, actionRequired, body: renderPlain({workId: work, eventType, status, summary, actionRequired})};
    const key = dedupe([work ?? '', eventType, recipientRef, String(TEMPLATE_VERSION), status, summary]);
    const id = randomUUID();
    try {
      this.db.prepare(
        'INSERT INTO notification_outbox(id,work,event_type,recipient_ref,dedupe_key,template_version,payload,state,created_at) VALUES(?,?,?,?,?,?,?,?,?)'
      ).run(id, work, eventType, recipientRef, key, TEMPLATE_VERSION, JSON.stringify(payload), 'queued', new Date().toISOString());
    } catch (e) {
      if (String(e.message).includes('UNIQUE')) return {id: null, deduplicated: true};
      throw e;
    }
    return {id, deduplicated: false};
  }

  list(work) {
    if (work) return this.db.prepare('SELECT * FROM notification_outbox WHERE work=? ORDER BY created_at').all(work);
    return this.db.prepare('SELECT * FROM notification_outbox ORDER BY created_at').all();
  }

  get(id) {
    const row = this.db.prepare('SELECT * FROM notification_outbox WHERE id=?').get(id);
    if (!row) throw Error('Unknown notification');
    return {...row, payload: JSON.parse(row.payload)};
  }

  setPreference(recipientRef, events, enabled = false) {
    if (!Array.isArray(events)) throw Error('events array required');
    const id = randomUUID();
    this.db.prepare(
      'INSERT INTO notification_preferences(id,recipient_ref,events,enabled,created_at) VALUES(?,?,?,?,?)'
    ).run(id, recipientRef, JSON.stringify(events), Number(enabled), new Date().toISOString());
    return {id, recipientRef, enabled};
  }
}
