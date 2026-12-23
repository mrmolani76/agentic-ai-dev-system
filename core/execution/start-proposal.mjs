import {discoverModules} from '../profiles/discover.mjs';
import {rolePolicy} from '../roles/registry.mjs';
import {propose,selectRoles,validatePlan,writerRoles} from './plan.mjs';

// start has no operator-approved scopes. Never fabricate them or emit an
// invalid executable writer. A separate reviewed plan is needed for edits.
export function startProposal(root,instruction,config={}) {
  const selected = selectRoles(instruction);
  const policy = rolePolicy(config);
  const technology = discoverModules(root);
  const roles = selected.filter(role => !writerRoles.has(role) && policy.allow.has(role));
  const plan = propose({instruction,roles},config);
  const deferredRoles = selected.filter(role => writerRoles.has(role) || !policy.allow.has(role)).map(role => ({
    role,state:'review-required',reason:policy.allow.has(role) ? 'Exact operator-approved writer paths required' : 'Role is not allowed by current delegation policy'
  }));
  const summary = technology.modules.map(m => `${m.path}: ${m.profiles.map(p=>p.id).join(', ')}`).join('; ') || 'No supported profile confirmed';
  plan.tasks[0].objective = `Analyze request and acceptance criteria against detected module evidence (${summary}). Confirm manifest signals and unknowns. Do not edit files.`;
  plan.tasks[1].objective = `Design a minimal solution for detected modules (${summary}). Identify dependencies and propose exact candidate file paths for operator review; no writes are authorized.`;
  const safe = validatePlan(plan);
  return {...safe,state:'review-required',mode:'analysis-only',executionAuthorized:false,technology,deferredRoles};
}
