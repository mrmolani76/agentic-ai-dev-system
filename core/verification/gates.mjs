const REQUIRED_ROLES = ['tester', 'reviewer', 'security'];

/** Aggregate independent gate outcomes for a work item. */
export function evaluateGates(engine, work, checkRuns = []) {
  const status = engine.status(work);
  const roleResults = Object.fromEntries(
    REQUIRED_ROLES.map(role => {
      const tasks = status.tasks.filter(t => t.role === role && !t.writer);
      const passed = tasks.length > 0 && tasks.every(t => t.state === 'passed');
      return [role, {passed, tasks: tasks.map(t => ({id: t.id, state: t.state}))}];
    })
  );
  const requiredChecks = checkRuns.filter(r => r.required !== false);
  const checkBlockers = requiredChecks.filter(r => ['failed', 'unavailable', 'interrupted', 'skipped'].includes(r.outcome));
  const allRolesPassed = REQUIRED_ROLES.every(r => roleResults[r].passed);
  const checksOk = checkBlockers.length === 0;
  return {
    work,
    roleResults,
    checkBlockers: checkBlockers.map(c => ({id: c.id, checkId: c.check_id, outcome: c.outcome})),
    verified: allRolesPassed && checksOk && status.state === 'verified',
    blockers: [
      ...(!allRolesPassed ? ['Independent role gates incomplete'] : []),
      ...(checkBlockers.length ? ['Required checks not passed'] : []),
    ],
  };
}
