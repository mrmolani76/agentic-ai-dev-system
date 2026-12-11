import {randomUUID} from 'node:crypto';

const KINDS = new Set(['architecture', 'convention', 'decision', 'bug', 'solution', 'constraint', 'lesson']);
const STATUSES = new Set(['candidate', 'approved', 'stale', 'superseded', 'archived']);
const now = () => new Date().toISOString();

export class MemoryStore {
  constructor(engine, projectScope = 'local') {
    this.engine = engine;
    this.db = engine.db;
    this.projectScope = projectScope;
  }

  add(input) {
    const {
      kind, title, body, tags = [], sourceWork = null, sourceTask = null,
      sourceEvidence = null, sourceRevision = null, status = 'candidate', supersedes = null,
    } = input ?? {};
    if (!KINDS.has(kind)) throw Error('Invalid memory kind');
    if (!STATUSES.has(status)) throw Error('Invalid memory status');
    if (typeof title !== 'string' || !title.trim() || title.length > 250) throw Error('Invalid title');
    if (typeof body !== 'string' || !body.trim() || body.length > 32000) throw Error('Invalid body');
    if (!Array.isArray(tags) || tags.some(t => typeof t !== 'string' || !t || t.length > 64)) throw Error('Invalid tags');
    const id = randomUUID();
    this.engine.tx(() => {
      this.db.prepare(
        'INSERT INTO memory_entries VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
      ).run(id, this.projectScope, kind, title.trim(), body.trim(), JSON.stringify(tags), sourceWork, sourceTask, sourceEvidence, sourceRevision, status, now(), null, supersedes);
      this.db.prepare('INSERT INTO memory_revisions VALUES(?,?,?,?,?,?)').run(randomUUID(), id, body.trim(), status, now(), 'created');
      if (sourceWork) this.engine.event(sourceWork, sourceTask, 'memory-added', {id, kind, status});
    });
    return {id, status};
  }

  review(id, status, note = '') {
    if (!STATUSES.has(status)) throw Error('Invalid status');
    return this.engine.tx(() => {
      const row = this.db.prepare('SELECT * FROM memory_entries WHERE id=? AND project_scope=?').get(id, this.projectScope);
      if (!row) throw Error('Unknown memory entry');
      this.db.prepare('UPDATE memory_entries SET status=?, reviewed_at=? WHERE id=?').run(status, now(), id);
      this.db.prepare('INSERT INTO memory_revisions VALUES(?,?,?,?,?,?)').run(randomUUID(), id, row.body, status, now(), note || 'review');
      return {id, status};
    });
  }

  archive(id) {
    return this.review(id, 'archived', 'archived');
  }

  get(id) {
    const row = this.db.prepare('SELECT * FROM memory_entries WHERE id=? AND project_scope=?').get(id, this.projectScope);
    if (!row) throw Error('Unknown memory entry');
    return {...row, tags: JSON.parse(row.tags)};
  }

  list({kind, status} = {}) {
    let rows = this.db.prepare('SELECT * FROM memory_entries WHERE project_scope=? ORDER BY created_at DESC').all(this.projectScope);
    if (kind) rows = rows.filter(r => r.kind === kind);
    if (status) rows = rows.filter(r => r.status === status);
    return rows.map(r => ({...r, tags: JSON.parse(r.tags)}));
  }
}
