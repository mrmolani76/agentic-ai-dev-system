import {listProfileIds, loadProfile, resolveForProject, planChecks} from './resolve.mjs';
import {assertDevelopmentPolicy} from '../../src/rulebook.mjs';

export function profilesCLI(root, config, args) {
  assertDevelopmentPolicy(config);
  const [cmd, ...rest] = args;
  if (cmd === 'list') return {profiles: listProfileIds()};
  if (cmd === 'detect') return resolveForProject(root);
  if (cmd === 'inspect' && rest.length === 1) return loadProfile(rest[0]);
  if (cmd === 'plan') {
    const work = rest[0] ?? null;
    return planChecks(root, work);
  }
  throw Error('profiles list | detect | inspect PROFILE-ID | plan [WORK]');
}
