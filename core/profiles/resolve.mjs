import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateProfile} from './validate.mjs';
import {detectProfiles} from './detect.mjs';

const profilesRoot = fileURLToPath(new URL('../../profiles/', import.meta.url));

export function listProfileIds() {
  return fs.readdirSync(profilesRoot, {withFileTypes: true})
    .filter(d => d.isDirectory() && fs.existsSync(path.join(profilesRoot, d.name, 'profile.json')))
    .map(d => d.name)
    .sort();
}

export function loadProfile(id) {
  if(!listProfileIds().includes(id))throw Error('Unknown profile ID');
  const file = path.join(profilesRoot, id, 'profile.json');
  if (!fs.existsSync(file)) throw Error('Unknown profile: ' + id);
  const profile = JSON.parse(fs.readFileSync(file, 'utf8'));
  validateProfile(profile);
  return profile;
}

export function resolveForProject(root) {
  const detected = detectProfiles(root);
  const resolved = [];
  for (const hit of detected) {
    try {
      resolved.push({...hit, profile: loadProfile(hit.id)});
    } catch {
      resolved.push({...hit, profile: null, error: 'profile spec missing'});
    }
  }
  return {detected: resolved, ambiguous: resolved.length > 1};
}

export function planChecks(root, work = null) {
  const {detected} = resolveForProject(root);
  const checks = [];
  for (const d of detected) {
    if (!d.profile) continue;
    for (const c of d.profile.checks) {
      checks.push({
        profileId: d.profile.id,
        kind: c.kind ?? 'unit',
        argv: c.argv,
        required: c.required !== false,
        acceptanceCriteria: c.acceptanceCriteria ?? '',
        work,
        note: 'Candidate only — requires operator review before verify register/run',
      });
    }
  }
  return {checks};
}
