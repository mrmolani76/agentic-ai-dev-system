export class RepairHistory {
  constructor(engine) {
    this.engine = engine;
    this.db = engine.db;
  }

  cycles(work) {
    return this.db.prepare('SELECT * FROM repair_cycles WHERE work=? ORDER BY created_at').all(work);
  }

  attempts(cycleId) {
    return this.db.prepare('SELECT * FROM repair_attempts WHERE cycle=? ORDER BY attempt').all(cycleId);
  }

  totalAttempts(work) {
    const rows = this.db.prepare(
      'SELECT SUM(attempts) AS n FROM repair_cycles WHERE work=?'
    ).get(work);
    return Number(rows?.n ?? 0);
  }
}
