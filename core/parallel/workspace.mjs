import fs from 'node:fs';
import path from 'node:path';
import {createHash, randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';

const hashDirMeta = root => {
  const git = path.join(root, '.git');
  if (!fs.existsSync(git)) return createHash('sha256').update(root).digest('hex');
  const head = spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], {encoding: 'utf8', shell: false});
  if (head.status !== 0) return createHash('sha256').update('no-head:' + root).digest('hex');
  return head.stdout.trim();
};

/**
 * Controlled workspace reservation. Git worktrees are not a sandbox; parallel
 * writers still require operator --confirm-isolated and policy opt-in.
 */
export class WorkspaceManager {
  constructor(engine, {workspacesRoot} = {}) {
    this.engine = engine;
    this.root = engine.root;
    this.workspacesRoot = workspacesRoot ?? path.join(engine.dir, 'workspaces');
  }

  ensureRoot() {
    fs.mkdirSync(this.workspacesRoot, {recursive: true, mode: 0o700});
    const st = fs.lstatSync(this.workspacesRoot);
    if (st.isSymbolicLink() || !st.isDirectory()) throw Error('Unsafe workspaces directory');
  }

  reserve(work, task, attempt) {
    this.ensureRoot();
    const id = 'ws-' + randomUUID();
    const baseDigest = hashDirMeta(this.root);
    const dir = path.join(this.workspacesRoot, id);
    if (fs.existsSync(dir)) throw Error('Workspace collision');
    // Controlled copy marker only — full tree copy is opt-in later; record intent.
    fs.mkdirSync(dir, {recursive: true, mode: 0o700});
    fs.writeFileSync(
      path.join(dir, 'WORKSPACE.json'),
      JSON.stringify({id, work, task, attempt, baseDigest, sourceRoot: this.root, createdAt: new Date().toISOString()}, null, 2),
      {flag: 'wx', mode: 0o600}
    );
    this.engine.db.prepare(
      'INSERT INTO worker_attempts(id,work,task,attempt,workspace_id,base_digest,state,started_at,ended_at,detail) VALUES(?,?,?,?,?,?,?,?,NULL,?)'
    ).run(randomUUID(), work, task, attempt, id, baseDigest, 'reserved', new Date().toISOString(), JSON.stringify({dir}));
    this.engine.event(work, task, 'workspace-reserved', {workspaceId: id, attempt, baseDigest});
    return {workspaceId: id, dir, baseDigest};
  }

  seal(work, task, attempt, state = 'sealed', detail = {}) {
    const row = this.engine.db.prepare(
      'SELECT * FROM worker_attempts WHERE work=? AND task=? AND attempt=? ORDER BY started_at DESC LIMIT 1'
    ).get(work, task, attempt);
    if (!row) throw Error('Unknown worker attempt');
    this.engine.db.prepare(
      'UPDATE worker_attempts SET state=?, ended_at=?, detail=? WHERE id=?'
    ).run(state, new Date().toISOString(), JSON.stringify(detail), row.id);
    this.engine.event(work, task, 'workspace-sealed', {workspaceId: row.workspace_id, attempt, state});
    return row.workspace_id;
  }

  list(work) {
    return this.engine.db.prepare('SELECT * FROM worker_attempts WHERE work=? ORDER BY started_at').all(work);
  }

  cleanup(work, {dryRun = true, confirmedStopped = false} = {}) {
    if (!dryRun && confirmedStopped !== true) throw Error('Cleanup requires --confirmed-stopped');
    this.ensureRoot();
    const rows = this.list(work).filter(r => ['sealed', 'quarantined', 'integrated'].includes(r.state));
    const removable = [];
    for (const r of rows) {
      const meta = r.detail ? JSON.parse(r.detail) : {};
      if (!/^ws-[0-9a-f-]{36}$/i.test(r.workspace_id ?? '')) throw Error('Invalid workspace ID');
      const dir = path.join(this.workspacesRoot, r.workspace_id);
      if (meta.dir && meta.dir !== dir) throw Error('Workspace path mismatch');
      if (fs.existsSync(dir) && !fs.lstatSync(dir).isDirectory()) throw Error('Unsafe cleanup target');
      if (!fs.existsSync(dir)) continue;
      removable.push({workspaceId: r.workspace_id, dir});
      if (!dryRun) {
        fs.rmSync(dir, {recursive: true, force: false});
        this.engine.db.prepare('UPDATE worker_attempts SET state=? WHERE id=?').run('cleaned', r.id);
      }
    }
    return {dryRun, removed: dryRun ? [] : removable, wouldRemove: removable};
  }
}
