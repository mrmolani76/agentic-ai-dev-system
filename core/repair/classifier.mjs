const CATEGORIES = [
  'test-failure', 'review-finding', 'security-finding', 'scope-violation',
  'missing-capability', 'permission-denied', 'timeout-uncertain',
  'state-integrity', 'merge-conflict', 'budget-exhausted',
];

const AUTO_ELIGIBLE = new Set(['test-failure', 'review-finding']);

export function classifyFailure({status, findings = [], blockers = [], summary = '', role} = {}) {
  const text = `${summary} ${findings.join(' ')} ${blockers.join(' ')}`.toLowerCase();
  let category = 'test-failure';
  if (/permission|denied|unauthorized/.test(text)) category = 'permission-denied';
  else if (/timeout|uncertain|interrupted/.test(text)) category = 'timeout-uncertain';
  else if (/scope|unauthorized path|out-of-scope/.test(text)) category = 'scope-violation';
  else if (/security|secret|credential/.test(text) || role === 'security') category = 'security-finding';
  else if (/conflict|overlap|stale base/.test(text)) category = 'merge-conflict';
  else if (/budget|prompt exceeds/.test(text)) category = 'budget-exhausted';
  else if (/missing|unavailable|not found/.test(text)) category = 'missing-capability';
  else if (role === 'reviewer') category = 'review-finding';
  else if (status === 'blocked') category = 'state-integrity';
  if (!CATEGORIES.includes(category)) category = 'test-failure';
  return {
    category,
    autoRepairEligible: AUTO_ELIGIBLE.has(category),
    requiresOperator: ['permission-denied', 'timeout-uncertain', 'scope-violation', 'security-finding', 'merge-conflict', 'budget-exhausted', 'missing-capability', 'state-integrity'].includes(category),
  };
}

export {CATEGORIES, AUTO_ELIGIBLE};
