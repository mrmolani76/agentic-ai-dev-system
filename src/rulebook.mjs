import {rolePolicy} from '../core/roles/registry.mjs';
// Shared rulebook destinations and fail-closed development policy.
export function rulebookTargets(variant) {
  const canonical = { path: 'AGENTS.md' };
  switch (variant) {
    case 'opencode': return [canonical];
    case 'claude': return [canonical, { path: '.claude/rules/aid-core.md' }];
    case 'cursor': return [canonical, { path: '.cursor/rules/aid-core.mdc', render: text => '---\ndescription: Agentic AI development safety and workflow rules\nalwaysApply: true\n---\n\n' + text }];
    case 'codex': return [{ path: 'AGENTS.md', external: true }];
    default: throw Error('Unknown variant: ' + variant);
  }
}
export function assertDevelopmentPolicy(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config) || config.mode !== 'development' || config.production !== false || config.githubShipping !== false) throw Error('Only development mode is supported');
  const writers = config.maxConcurrentWriters;
  if (!Number.isInteger(writers) || writers < 1 || writers > 2) throw Error('maxConcurrentWriters must be 1 or 2');
  // Writers >1 require an explicit operator isolation attestation in project config.
  if (writers > 1 && config.isolationVerified !== true) throw Error('Exactly one writer is permitted until workspace isolation is verified');
  if (!Number.isInteger(config.maxRetries) || config.maxRetries < 0 || config.maxRetries > 3) throw Error('Retry limit must be an integer from 0 to 3');
  if (config.maxConcurrentAgents !== undefined) {
    if (!Number.isInteger(config.maxConcurrentAgents) || config.maxConcurrentAgents < 1 || config.maxConcurrentAgents > 4) {
      throw Error('maxConcurrentAgents must be an integer from 1 to 4');
    }
  }
  for (const key of ['runtimeMemory','runtimeModelRouting','workflowNotifications','emailShipping']) {
    if (config[key] !== undefined && typeof config[key] !== 'boolean') throw Error(`${key} must be boolean`);
  }
  rolePolicy(config);
  return true;
}
