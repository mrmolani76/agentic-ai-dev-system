const now = () => new Date().toISOString();

/** Normalize relative paths and detect ancestor/exact overlaps. */
export function canonicalPath(p) {
  if (typeof p !== 'string' || !p || p.includes('\\') || p.includes('\0') || p.startsWith('/') || /^[a-z]:/i.test(p)) {
    throw Error('Invalid lock path');
  }
  const parts = p.split('/');
  if (parts.some(x => !x || x === '.' || x === '..')) throw Error('Unsafe lock path');
  return parts.join('/');
}

function overlaps(a, b) {
  a=a.toLowerCase(); b=b.toLowerCase();
  return a === b || a.startsWith(b + '/') || b.startsWith(a + '/');
}

export class PathLocks {
  constructor(engine) {
    this.engine = engine;
    this.db = engine.db;
  }

  /** Acquire exclusive write locks for paths; fails closed on conflict. */
  acquire(work, task, attempt, paths, mode = 'write') {
    if (!['read', 'write'].includes(mode)) throw Error('Invalid lock mode');
    const normalized = [...new Set(paths.map(canonicalPath))].sort();
    return this.engine.tx(() => {
      const held = this.db.prepare('SELECT * FROM path_locks').all();
      for (const p of normalized) {
        for (const h of held) {
          if (!overlaps(p, h.path)) continue;
          if (h.work === work && h.task === task && h.attempt === attempt) continue;
          // Exclusive reservations also for read locks; never replace another owner.
          throw Error(`Path lock conflict: ${p} held by ${h.task}`);
        }
      }
      const at = now();
      for (const p of normalized) {
        this.db.prepare(
          'INSERT INTO path_locks(work,path,task,attempt,mode,leased_at,expires_at) VALUES(?,?,?,?,?,?,NULL) ON CONFLICT(work,path) DO UPDATE SET task=excluded.task, attempt=excluded.attempt, mode=excluded.mode, leased_at=excluded.leased_at'
        ).run(work, p, task, attempt, mode, at);
      }
      this.engine.event(work, task, 'path-lock-acquired', { attempt, paths: normalized, mode });
      return normalized;
    });
  }

  release(work, task, attempt) {
    return this.engine.tx(() => {
      const rows = this.db.prepare('SELECT path FROM path_locks WHERE work=? AND task=? AND attempt=?').all(work, task, attempt);
      this.db.prepare('DELETE FROM path_locks WHERE work=? AND task=? AND attempt=?').run(work, task, attempt);
      this.engine.event(work, task, 'path-lock-released', { attempt, paths: rows.map(r => r.path) });
      return rows.length;
    });
  }

  list(work) {
    return this.db.prepare('SELECT * FROM path_locks WHERE work=? ORDER BY path').all(work);
  }
}
