import {randomUUID} from 'node:crypto';
import {ModelRegistry} from './registry.mjs';

const STRONG_ROLES = new Set(['architect', 'debugger', 'security', 'reviewer']);

export class ModelRouter {
  constructor(engine) {
    this.engine = engine;
    this.db = engine.db;
    this.registry = new ModelRegistry(engine);
  }

  route({work = null, task = null, role = 'analyst', complexity = 'routine', client = null, override = null, strictClient = false} = {}) {
    if (strictClient && !client) throw Error('Strict routing requires a client');
    const models = this.registry.list().filter(m => m.status === 'configured' &&
      (!client || (strictClient ? m.client === client : !m.client || m.client === client)));
    if (override) {
      const hit = models.find(m => m.id === override || m.model === override);
      if (!hit) throw Error('Override model not configured');
      if (STRONG_ROLES.has(role) && !hit.capabilities.includes('reasoning')) {
        throw Error('Override lacks required capabilities for role');
      }
      return this.record(work, task, hit, null, 'explicit-override');
    }
    if (!models.length) {
      return this.record(work, task, null, null, 'no-configured-models');
    }
    let candidates = models;
    if (STRONG_ROLES.has(role) || complexity === 'complex') {
      const strong = candidates.filter(m => m.capabilities.includes('reasoning'));
      if (strong.length || strictClient) candidates = strong;
    }
    if (!candidates.length) return this.record(work, task, null, null, 'no-compatible-model');
    const selected = candidates[0];
    const fallback = candidates[1] ?? null;
    return this.record(work, task, selected, fallback, `role=${role};complexity=${complexity}`);
  }

  record(work, task, selected, fallback, reason) {
    const id = randomUUID();
    this.db.prepare('INSERT INTO routing_decisions VALUES(?,?,?,?,?,?,?)')
      .run(id, work, task, selected?.id ?? null, fallback?.id ?? null, reason, new Date().toISOString());
    return {
      decisionId: id,
      selected: selected ? {id: selected.id, provider: selected.provider, model: selected.model} : null,
      fallback: fallback ? {id: fallback.id, provider: fallback.provider, model: fallback.model} : null,
      reason,
    };
  }
}
