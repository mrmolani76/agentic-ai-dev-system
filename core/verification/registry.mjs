import {randomUUID} from 'node:crypto';

const KINDS = new Set(['unit', 'integration', 'e2e', 'security', 'review']);

function validateArgv(argv) {
  if (!Array.isArray(argv) || !argv.length || argv.length > 32) throw Error('Invalid argv');
  if (argv.some(a => typeof a !== 'string' || !a || a.length > 512 || /[;&|`$]/.test(a))) {
    throw Error('Unsafe argv rejected');
  }
  return argv;
}

export class CheckRegistry {
  constructor(engine) {
    this.engine = engine;
    this.db = engine.db;
  }

  register(def) {
    const {
      id = randomUUID(), work = null, kind, argv, cwd = null, required = true,
      timeoutMs = 120000, environmentProfile = 'local', expectedArtifacts = [],
      acceptanceCriteria = '',
    } = def ?? {};
    if (!KINDS.has(kind)) throw Error('Invalid check kind');
    if (!Number.isInteger(timeoutMs) || timeoutMs < 10 || timeoutMs > 900000) throw Error('Invalid timeout');
    if(typeof required!=='boolean'||!Array.isArray(expectedArtifacts)||expectedArtifacts.some(p=>typeof p!=='string'||p.startsWith('/')||p.split('/').some(x=>!x||x==='.'||x==='..')))throw Error('Invalid required or artifact paths');
    if(work!==null)this.engine.status(work);
    const cleanArgv = validateArgv(argv);
    if(!/^[a-zA-Z0-9][a-zA-Z0-9_.+-]*$/.test(cleanArgv[0]))throw Error('Executable must be a native name');
    this.db.prepare(
      'INSERT INTO check_definitions(id,work,kind,argv,cwd,required,timeout_ms,environment_profile,expected_artifacts,acceptance_criteria) VALUES(?,?,?,?,?,?,?,?,?,?)'
    ).run(id, work, kind, JSON.stringify(cleanArgv), cwd, Number(required), timeoutMs, environmentProfile, JSON.stringify(expectedArtifacts), acceptanceCriteria);
    return {id, kind, argv: cleanArgv, required};
  }

  list(work = null) {
    if (work) return this.db.prepare('SELECT * FROM check_definitions WHERE work IS NULL OR work=? ORDER BY kind,id').all(work)
      .map(r => ({...r, argv: JSON.parse(r.argv), expectedArtifacts: JSON.parse(r.expected_artifacts), required: Boolean(r.required)}));
    return this.db.prepare('SELECT * FROM check_definitions ORDER BY kind,id').all()
      .map(r => ({...r, argv: JSON.parse(r.argv), expectedArtifacts: JSON.parse(r.expected_artifacts), required: Boolean(r.required)}));
  }

  get(id) {
    const r = this.db.prepare('SELECT * FROM check_definitions WHERE id=?').get(id);
    if (!r) throw Error('Unknown check');
    return {...r, argv: JSON.parse(r.argv), expectedArtifacts: JSON.parse(r.expected_artifacts), required: Boolean(r.required)};
  }
}
