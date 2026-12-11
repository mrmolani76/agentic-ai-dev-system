import fs from 'node:fs';
import {WorkflowEngine} from '../workflow/engine.mjs';
import {profileProposal,registerProfileChecks} from './integration.mjs';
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
    return profileProposal(root, work);
  }
  if(cmd==='apply'&&rest.length===2){const e=new WorkflowEngine(root);try{return registerProfileChecks(e,rest[0],JSON.parse(fs.readFileSync(rest[1],'utf8')));}finally{e.close();}}
  throw Error('profiles list | detect | inspect PROFILE-ID | plan [WORK]');
}
