import fs from 'node:fs';
import path from 'node:path';

/** Optional supplemental memory index; WorkTracker still owns work/MEMORY.md. */
export class MemoryProjection {
  constructor(engine, store) {
    this.engine = engine;
    this.store = store;
  }

  sync() {
    const entries = this.store.list();
    const dir = path.join(this.engine.root, 'work', 'memory');
    fs.mkdirSync(dir, {recursive: true, mode: 0o700});
    const lines = [
      '# Memory index',
      '',
      'Projection from SQLite memory_entries. Curated facts only; not a permission grant.',
      '',
      ...entries.map(e => `- ${e.id} | ${e.kind} | ${e.status} | ${e.title}`),
      '',
    ];
    const file = path.join(dir, 'INDEX.md');
    if (fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink()) throw Error('Unsafe memory index');
    fs.writeFileSync(file, lines.join('\n'), {mode: 0o600});
    return {entries: entries.length, file};
  }
}
