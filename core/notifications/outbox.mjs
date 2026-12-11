import {createHash, randomUUID} from 'node:crypto';
import {validRecipient} from './transport.mjs';
import {TEMPLATE_VERSION, renderPlain} from './templates.mjs';

const dedupe = parts => createHash('sha256').update(JSON.stringify(parts)).digest('hex');

const EVENTS=new Set(['work-completed','work-blocked','verification-pending','approval-required','delivery-completed','delivery-uncertain']);
export const currentPreference=(db,recipient)=>db.prepare('SELECT * FROM notification_preferences WHERE recipient_ref=? ORDER BY rowid DESC LIMIT 1').get(recipient);
export class NotificationOutbox {
  constructor(engine) {
    this.engine = engine;
    this.db = engine.db;
  }

  enqueue({work = null, eventType, recipientRef, status = '', summary = '', actionRequired = ''}) {
    if(!validRecipient(recipientRef)||!EVENTS.has(eventType))throw Error('Invalid recipient or event');
    if(work!==null)this.engine.status(work);
    const pref=currentPreference(this.db,recipientRef);
    if(!pref?.enabled)throw Error('Recipient not allowlisted/enabled');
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

  enqueueEvent(work,eventType,status){
    if(!EVENTS.has(eventType))throw Error('Unknown event');
    const recipients=this.db.prepare('SELECT DISTINCT recipient_ref FROM notification_preferences').all();
    return recipients.filter(r=>{const p=currentPreference(this.db,r.recipient_ref);return p?.enabled&&JSON.parse(p.events).includes(eventType)}).map(r=>this.enqueue({work,eventType,recipientRef:r.recipient_ref,status,summary:'Review local workflow report for details.'}));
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
    if(!validRecipient(recipientRef)||!Array.isArray(events)||events.some(e=>!EVENTS.has(e))||typeof enabled!=='boolean')throw Error('Invalid recipient, events or enabled flag');
    const id = randomUUID();
    this.db.prepare(
      'INSERT INTO notification_preferences(id,recipient_ref,events,enabled,created_at) VALUES(?,?,?,?,?)'
    ).run(id, recipientRef, JSON.stringify(events), Number(enabled), new Date().toISOString());
    return {id, recipientRef, enabled};
  }
}
