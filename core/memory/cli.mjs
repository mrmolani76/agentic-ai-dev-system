import fs from 'node:fs';
import {WorkflowEngine} from '../workflow/engine.mjs';
import {MemoryStore} from './store.mjs';
import {MemoryRetrieve} from './retrieve.mjs';
import {MemoryProjection} from './projection.mjs';

export function memoryCLI(root, args) {
  const [cmd, ...rest] = args;
  const e = new WorkflowEngine(root);
  try {
    const store = new MemoryStore(e);
    const retrieve = new MemoryRetrieve(store);
    const projection = new MemoryProjection(e, store);
    if (cmd === 'add' && rest.length === 1) return store.add(JSON.parse(fs.readFileSync(rest[0], 'utf8')));
    if (cmd === 'search' && rest.length >= 1) return retrieve.search(rest.join(' '));
    if (cmd === 'review' && rest.length === 2) return store.review(rest[0], rest[1]);
    if (cmd === 'archive' && rest.length === 1) return store.archive(rest[0]);
    if (cmd === 'list') return {entries: store.list()};
    if (cmd === 'sync') return projection.sync();
    throw Error('memory add ENTRY.json | search QUERY | review ID STATUS | archive ID | list | sync');
  } finally {
    e.close();
  }
}
