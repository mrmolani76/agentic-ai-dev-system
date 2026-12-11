/** Local git helpers — no force push, no auto commit without approval path. */
export function assertNoForce(args) {
  if (args.some(a => a === '--force' || a === '-f' || a === '--force-with-lease')) {
    throw Error('Force push refused');
  }
}

export function assertMainOnly(branch) {
  if (branch !== 'main') throw Error('Feature branches and PRs disabled by main-only policy');
}
