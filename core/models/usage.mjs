import {randomUUID} from 'node:crypto';

export class UsageTracker {
  constructor(engine) {
    this.engine = engine;
    this.db = engine.db;
  }

  record({work = null, tokens = null, costEstimate = null, currency = null, source = 'reported', note = ''}) {
    if (tokens !== null && (!Number.isInteger(tokens) || tokens < 0)) throw Error('Invalid tokens');
    const id = randomUUID();
    this.db.prepare('INSERT INTO usage_records VALUES(?,?,?,?,?,?,?,?)')
      .run(id, work, tokens, costEstimate, currency, source, new Date().toISOString(), note);
    return {id};
  }
}
