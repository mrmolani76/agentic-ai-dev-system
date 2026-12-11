/** Bootstrap additive Phase 05–13 tables. Safe to call on every engine open. */
export function ensurePhaseSchema(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);`);
  const history=db.prepare('SELECT version,name FROM schema_migrations ORDER BY version').all();
  const known=['additive-baseline','phase-16-recovery'];
  if(history.some((row,i)=>row.version!==i+1||row.name!==known[i]||i>=known.length))throw Error('Unknown or inconsistent schema migration history; use a compatible framework');
  // Execution tables also belong to the base workflow schema. Recovery and
  // cancellation can run before a native ExecutionRunner is constructed.
  db.exec(`
CREATE TABLE IF NOT EXISTS execution_plans(work TEXT PRIMARY KEY REFERENCES works(id), spec TEXT NOT NULL, variant TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS execution_results(work TEXT NOT NULL, task TEXT NOT NULL, attempt INTEGER NOT NULL, result TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY(work,task,attempt), FOREIGN KEY(work,task) REFERENCES tasks(work,id));
CREATE TABLE IF NOT EXISTS work_cancellations(
  work TEXT PRIMARY KEY REFERENCES works(id), reason TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS task_leases(
  work TEXT NOT NULL, task TEXT NOT NULL, token TEXT NOT NULL, attempt INTEGER NOT NULL,
  issued_at TEXT NOT NULL, expires_at TEXT NOT NULL, PRIMARY KEY(work,task),
  FOREIGN KEY(work,task) REFERENCES tasks(work,id));
CREATE TABLE IF NOT EXISTS controller_guard(
  slot INTEGER PRIMARY KEY CHECK(slot=1), id TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, work TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS verification_sessions(
  id TEXT PRIMARY KEY, work TEXT NOT NULL, gate_work TEXT NOT NULL, digest TEXT NOT NULL, definitions_digest TEXT NOT NULL, state TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS verification_session_runs(
  session TEXT NOT NULL REFERENCES verification_sessions(id), run TEXT NOT NULL REFERENCES check_runs(id), PRIMARY KEY(session,run));
CREATE TABLE IF NOT EXISTS path_locks(
  work TEXT NOT NULL, path TEXT NOT NULL, task TEXT NOT NULL, attempt INTEGER NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('read','write')), leased_at TEXT NOT NULL, expires_at TEXT,
  PRIMARY KEY(work, path),
  FOREIGN KEY(work, task) REFERENCES tasks(work, id));
CREATE TABLE IF NOT EXISTS worker_attempts(
  id TEXT PRIMARY KEY, work TEXT NOT NULL, task TEXT NOT NULL, attempt INTEGER NOT NULL,
  workspace_id TEXT, base_digest TEXT, state TEXT NOT NULL,
  started_at TEXT NOT NULL, ended_at TEXT, detail TEXT,
  UNIQUE(work, task, attempt),
  FOREIGN KEY(work, task) REFERENCES tasks(work, id));
CREATE TABLE IF NOT EXISTS parallel_batches(
  id TEXT PRIMARY KEY, work TEXT NOT NULL, created_at TEXT NOT NULL, capacity INTEGER NOT NULL,
  state TEXT NOT NULL, detail TEXT);
CREATE TABLE IF NOT EXISTS integration_journal(
  id TEXT PRIMARY KEY, work TEXT NOT NULL, batch TEXT, task TEXT, attempt INTEGER,
  kind TEXT NOT NULL, digest TEXT, at TEXT NOT NULL, detail TEXT,
  FOREIGN KEY(work) REFERENCES works(id));

CREATE TABLE IF NOT EXISTS memory_entries(
  id TEXT PRIMARY KEY, project_scope TEXT NOT NULL, kind TEXT NOT NULL,
  title TEXT NOT NULL, body TEXT NOT NULL, tags TEXT NOT NULL,
  source_work TEXT, source_task TEXT, source_evidence TEXT, source_revision TEXT,
  status TEXT NOT NULL, created_at TEXT NOT NULL, reviewed_at TEXT, supersedes TEXT);
CREATE TABLE IF NOT EXISTS memory_revisions(
  id TEXT PRIMARY KEY, entry TEXT NOT NULL REFERENCES memory_entries(id),
  body TEXT NOT NULL, status TEXT NOT NULL, at TEXT NOT NULL, note TEXT);
CREATE TABLE IF NOT EXISTS memory_links(
  id TEXT PRIMARY KEY, from_entry TEXT NOT NULL REFERENCES memory_entries(id),
  to_entry TEXT NOT NULL REFERENCES memory_entries(id), relation TEXT NOT NULL, at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS repair_cycles(
  id TEXT PRIMARY KEY, work TEXT NOT NULL REFERENCES works(id),
  failing_task TEXT, category TEXT NOT NULL, state TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, detail TEXT);
CREATE TABLE IF NOT EXISTS repair_attempts(
  id TEXT PRIMARY KEY, cycle TEXT NOT NULL REFERENCES repair_cycles(id),
  attempt INTEGER NOT NULL, repair_task TEXT, fingerprint TEXT,
  state TEXT NOT NULL, at TEXT NOT NULL, detail TEXT);
CREATE TABLE IF NOT EXISTS check_invalidations(
  id TEXT PRIMARY KEY, work TEXT NOT NULL, check_id TEXT, snapshot_digest TEXT,
  reason TEXT NOT NULL, at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS check_definitions(
  id TEXT PRIMARY KEY, work TEXT, kind TEXT NOT NULL, argv TEXT NOT NULL,
  cwd TEXT, required INTEGER NOT NULL, timeout_ms INTEGER NOT NULL,
  environment_profile TEXT, expected_artifacts TEXT, acceptance_criteria TEXT);
CREATE TABLE IF NOT EXISTS check_runs(
  id TEXT PRIMARY KEY, check_id TEXT NOT NULL, work TEXT NOT NULL,
  snapshot_digest TEXT, attempt INTEGER, started_at TEXT, ended_at TEXT,
  exit_code INTEGER, outcome TEXT NOT NULL, summary TEXT, artifact_digests TEXT,
  truncated INTEGER NOT NULL DEFAULT 0, failure_reason TEXT);
CREATE TABLE IF NOT EXISTS evidence_artifacts(
  id TEXT PRIMARY KEY, run TEXT NOT NULL REFERENCES check_runs(id),
  path TEXT NOT NULL, digest TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS verification_snapshots(
  id TEXT PRIMARY KEY, work TEXT NOT NULL, digest TEXT NOT NULL, at TEXT NOT NULL, detail TEXT);

CREATE TABLE IF NOT EXISTS approval_requests(
  id TEXT PRIMARY KEY, work TEXT NOT NULL, operation TEXT NOT NULL,
  scope_digest TEXT NOT NULL, head TEXT, evidence_digest TEXT,
  status TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS approval_decisions(
  id TEXT PRIMARY KEY, request TEXT NOT NULL REFERENCES approval_requests(id),
  decision TEXT NOT NULL CHECK(decision IN ('approved','denied','revoked')),
  actor_ref TEXT, at TEXT NOT NULL, note TEXT);
CREATE TABLE IF NOT EXISTS approval_consumptions(
  id TEXT PRIMARY KEY, request TEXT NOT NULL REFERENCES approval_requests(id),
  operation TEXT NOT NULL, at TEXT NOT NULL, outcome TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS delivery_intents(
  id TEXT PRIMARY KEY, work TEXT NOT NULL, branch TEXT NOT NULL,
  expected_head TEXT, diff_digest TEXT, status TEXT NOT NULL,
  created_at TEXT NOT NULL, detail TEXT);
CREATE TABLE IF NOT EXISTS delivery_attempts(
  id TEXT PRIMARY KEY, intent TEXT NOT NULL REFERENCES delivery_intents(id),
  approval TEXT, at TEXT NOT NULL, outcome TEXT NOT NULL, detail TEXT);
CREATE TABLE IF NOT EXISTS remote_checks(
  id TEXT PRIMARY KEY, intent TEXT NOT NULL REFERENCES delivery_intents(id),
  commit_sha TEXT, name TEXT NOT NULL, status TEXT NOT NULL, at TEXT NOT NULL, detail TEXT);

CREATE TABLE IF NOT EXISTS notification_preferences(
  id TEXT PRIMARY KEY, recipient_ref TEXT NOT NULL, events TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS notification_outbox(
  id TEXT PRIMARY KEY, work TEXT, event_type TEXT NOT NULL, recipient_ref TEXT NOT NULL,
  dedupe_key TEXT NOT NULL UNIQUE, template_version INTEGER NOT NULL,
  payload TEXT NOT NULL, state TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS notification_attempts(
  id TEXT PRIMARY KEY, outbox TEXT NOT NULL REFERENCES notification_outbox(id),
  at TEXT NOT NULL, outcome TEXT NOT NULL, detail TEXT);

CREATE TABLE IF NOT EXISTS model_profiles(
  id TEXT PRIMARY KEY, provider TEXT NOT NULL, model TEXT NOT NULL,
  client TEXT, context_limit INTEGER, capabilities TEXT NOT NULL,
  privacy_class TEXT, cost_meta TEXT, status TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS routing_decisions(
  id TEXT PRIMARY KEY, work TEXT, task TEXT, selected TEXT, fallback TEXT,
  reason TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS model_attempts(
  id TEXT PRIMARY KEY, decision TEXT REFERENCES routing_decisions(id),
  model TEXT NOT NULL, outcome TEXT NOT NULL, at TEXT NOT NULL, detail TEXT);
CREATE TABLE IF NOT EXISTS usage_records(
  id TEXT PRIMARY KEY, work TEXT, tokens INTEGER, cost_estimate REAL,
  currency TEXT, source TEXT NOT NULL, at TEXT NOT NULL, note TEXT);
`);
  for(let i=history.length;i<known.length;i++)db.prepare('INSERT INTO schema_migrations VALUES(?,?,?)').run(i+1,known[i],new Date().toISOString());
}
