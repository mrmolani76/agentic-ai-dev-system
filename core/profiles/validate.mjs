const REQUIRED = ['id', 'version', 'detection', 'roles', 'checks'];

export function validateProfile(profile) {
  if (!profile || typeof profile !== 'object') throw Error('Invalid profile');
  for (const k of REQUIRED) if (!(k in profile)) throw Error('Missing profile field: ' + k);
  if (typeof profile.id !== 'string' || !/^[a-z0-9-]+$/.test(profile.id)) throw Error('Invalid profile id');
  if (!Array.isArray(profile.checks)) throw Error('checks must be array');
  for (const c of profile.checks) {
    if (!Array.isArray(c.argv) || c.argv.some(a => typeof a !== 'string')) throw Error('Invalid check argv');
  }
  return true;
}
