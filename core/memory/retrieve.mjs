import {isActive, sanitizeForPrompt} from './policy.mjs';
import {MAX_PROMPT_BYTES} from '../communication/mailbox.mjs';

export class MemoryRetrieve {
  constructor(store) {
    this.store = store;
  }

  search(query, {limit = 5, role = null, budgetBytes = Math.min(16 * 1024, MAX_PROMPT_BYTES / 4)} = {}) {
    if (typeof query !== 'string' || !query.trim()) throw Error('Query required');
    const q = query.toLowerCase();
    const terms = q.split(/\s+/).filter(Boolean);
    const scored = [];
    for (const entry of this.store.list()) {
      if (!isActive(entry) && entry.status !== 'candidate') continue;
      if (entry.status === 'stale' || entry.status === 'superseded' || entry.status === 'archived') continue;
      const hay = `${entry.title} ${entry.body} ${entry.tags.join(' ')} ${entry.kind}`.toLowerCase();
      let score = 0;
      for (const t of terms) if (hay.includes(t)) score++;
      if (role && entry.tags.includes(role)) score += 2;
      if (score > 0) scored.push({score, entry});
    }
    scored.sort((a, b) => b.score - a.score || b.entry.created_at.localeCompare(a.entry.created_at));
    const out = [];
    let used = 0;
    for (const {entry, score} of scored.slice(0, limit * 3)) {
      const snippet = sanitizeForPrompt(entry);
      const size = Buffer.byteLength(snippet, 'utf8');
      if (used + size > budgetBytes) continue;
      out.push({id: entry.id, kind: entry.kind, status: entry.status, title: entry.title, score, snippet, provenance: {sourceWork: entry.source_work, sourceRevision: entry.source_revision}});
      used += size;
      if (out.length >= limit) break;
    }
    return {query, results: out, bytes: used, omittedBudget: used >= budgetBytes};
  }
}
