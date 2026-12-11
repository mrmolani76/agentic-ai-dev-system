export class ModelBudget {
  constructor(engine, {perWorkTokenLimit = 500000} = {}) {
    this.engine = engine;
    this.db = engine.db;
    this.perWorkTokenLimit = perWorkTokenLimit;
  }

  usage(work) {
    const rows = this.db.prepare('SELECT * FROM usage_records WHERE work=? ORDER BY at').all(work);
    const tokens = rows.reduce((n, r) => n + (r.tokens ?? 0), 0);
    return {
      work,
      tokens,
      limit: this.perWorkTokenLimit,
      remaining: Math.max(0, this.perWorkTokenLimit - tokens),
      exhausted: tokens >= this.perWorkTokenLimit,
      records: rows,
    };
  }

  assertWithinBudget(work) {
    const u = this.usage(work);
    if (u.exhausted) throw Error('Model budget exhausted for work');
    return u;
  }
}
