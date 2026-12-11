// Shared rulebook destinations and fail-closed development policy.
export function rulebookTargets(variant) {
  const canonical = { path: 'AGENTS.md' };
  switch (variant) {
    case 'opencode': return [canonical];
    case 'claude': return [canonical, { path: '.claude/rules/aid-core.md' }];
    case 'cursor': return [canonical, { path: '.cursor/rules/aid-core.mdc', render: text => '---\ndescription: Agentic AI development safety and workflow rules\nalwaysApply: true\n---\n\n' + text }];
    default: throw Error('Unknown variant: ' + variant);
  }
}
export function assertDevelopmentPolicy(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config) || config.mode !== 'development' || config.production !== false || config.githubShipping !== false) throw Error('Only development mode is supported');
  if (config.maxConcurrentWriters !== 1) throw Error('Exactly one writer is permitted until workspace isolation is verified');
  if (!Number.isInteger(config.maxRetries) || config.maxRetries < 0 || config.maxRetries > 3) throw Error('Retry limit must be an integer from 0 to 3');
  return true;
}
