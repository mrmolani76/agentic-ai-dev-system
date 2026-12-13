import {randomUUID} from 'node:crypto';

export class ModelRegistry {
  constructor(engine) {
    this.engine = engine;
    this.db = engine.db;
  }

  upsert({provider, model, client = null, contextLimit = 128000, capabilities = [], privacyClass = 'standard', costMeta = {}, status = 'configured'}) {
    if (typeof provider !== 'string' || !provider.trim() || typeof model !== 'string' || !model.trim()) throw Error('provider and model required');
    if (client !== null && !['opencode','claude','cursor','codex'].includes(client)) throw Error('Unsupported model client');
    const existing = this.db.prepare("SELECT id FROM model_profiles WHERE provider=? AND model=? AND IFNULL(client,'')=IFNULL(?, '')").get(provider, model, client);
    if (existing) {
      this.db.prepare(
        'UPDATE model_profiles SET context_limit=?, capabilities=?, privacy_class=?, cost_meta=?, status=? WHERE id=?'
      ).run(contextLimit, JSON.stringify(capabilities), privacyClass, JSON.stringify(costMeta), status, existing.id);
      return {id: existing.id, updated: true};
    }
    const id = randomUUID();
    this.db.prepare(
      'INSERT INTO model_profiles VALUES(?,?,?,?,?,?,?,?,?)'
    ).run(id, provider, model, client, contextLimit, JSON.stringify(capabilities), privacyClass, JSON.stringify(costMeta), status);
    return {id, updated: false};
  }

  list() {
    return this.db.prepare('SELECT * FROM model_profiles ORDER BY provider,model').all()
      .map(r => ({...r, capabilities: JSON.parse(r.capabilities), costMeta: JSON.parse(r.cost_meta || '{}')}));
  }

  get(id) {
    const r = this.db.prepare('SELECT * FROM model_profiles WHERE id=?').get(id);
    if (!r) throw Error('Unknown model profile');
    return {...r, capabilities: JSON.parse(r.capabilities), costMeta: JSON.parse(r.cost_meta || '{}')};
  }
}
