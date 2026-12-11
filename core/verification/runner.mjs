import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {CheckRegistry} from './registry.mjs';

/**
 * Observed check runner. Implemented for operator use; this work session does not invoke it.
 * Missing executable => unavailable (never pass).
 */
export class VerificationRunner {
  constructor(engine, {resolveExecutable = findOnPath} = {}) {
    this.engine = engine;
    this.db = engine.db;
    this.registry = new CheckRegistry(engine);
    this.resolveExecutable = resolveExecutable;
  }

  runCheck(work, checkId, {snapshotDigest = null, dryRun = false} = {}) {
    const def = this.registry.get(checkId);
    const started = new Date().toISOString();
    const id = randomUUID();
    if (dryRun) {
      return {id, checkId, work, outcome: 'skipped', summary: 'dry-run; not executed', startedAt: started, endedAt: started};
    }
    let executable;
    try {
      executable = this.resolveExecutable(def.argv[0]);
    } catch {
      const ended = new Date().toISOString();
      this.persist(id, def, work, snapshotDigest, started, ended, null, 'unavailable', 'Executable not found', true);
      return {id, checkId, outcome: 'unavailable', failureReason: 'Executable not found'};
    }
    const root = fs.realpathSync(this.engine.root);
    const cwd = fs.realpathSync(def.cwd ? path.resolve(root, def.cwd) : root);
    const relative = path.relative(root,cwd);
    if (relative==='..' || relative.startsWith('..'+path.sep) || path.isAbsolute(relative)) throw Error('cwd escapes project');
    const result = spawnSync(executable, def.argv.slice(1), {
      cwd,
      encoding: 'utf8',
      shell: false,
      timeout: def.timeout_ms,
      maxBuffer: 1024 * 1024,
      env: {...process.env, AID_VERIFICATION: '1'},
    });
    const ended = new Date().toISOString();
    const truncated = Boolean(result.error && /maxBuffer/i.test(String(result.error)));
    let outcome = 'failed';
    if (result.error && /ETIMEDOUT|timed out/i.test(String(result.error))) outcome = 'interrupted';
    else if (result.status === 0) outcome = 'passed';
    else if (result.error && /ENOENT/.test(String(result.error))) outcome = 'unavailable';
    const summary = ((result.stdout || '') + '\n' + (result.stderr || '')).slice(0, 4000);
    this.persist(id, def, work, snapshotDigest, started, ended, result.status, outcome, summary, truncated);
    return {id, checkId, outcome, exitCode: result.status, summary: summary.slice(0, 500)};
  }

  persist(id, def, work, snapshotDigest, started, ended, exitCode, outcome, summary, truncated) {
    this.db.prepare(
      'INSERT INTO check_runs(id,check_id,work,snapshot_digest,attempt,started_at,ended_at,exit_code,outcome,summary,artifact_digests,truncated,failure_reason) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)'
    ).run(id, def.id, work, snapshotDigest, null, started, ended, exitCode, outcome, summary, '[]', Number(truncated), outcome === 'passed' ? null : summary.slice(0, 500));
  }
}

function findOnPath(command) {
  if (command.includes('/') || command.includes('\\')) {
    if (!fs.existsSync(command)) throw Error('missing');
    return command;
  }
  const pathEnv = process.env.PATH || '';
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir || !path.isAbsolute(dir)) continue;
    const candidate = path.join(dir, command);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch { /* continue */ }
  }
  throw Error('missing');
}
