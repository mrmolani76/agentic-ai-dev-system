# Offline functional testing and stabilization (Phases 20 / 22)

Scope: owner requested that live integration tests be left pending and the remaining offline work be completed. No native AI client/provider calls, live Docker/sandbox execution, production access, external email delivery or framework GitHub/release/publication operations were performed.

## Evidence and baseline

- Remote source baseline: `df0ffb6d7dc112bd8a5e2835f5e54af85bef5d4b`, Git tree `1f10cb1504a4a16c4a2c17d5ebeb9e58736673cd`.
- Reconstructed full tracked tree verified against that hash in a local isolated worktree. Local reconstruction commit identity is different from the remote commit. No live remote checkout/credential use was required for the tests.
- Linux, Node.js 22.16.0, temporary fixture directories and reduced environment; `npm test` (`node --test`).

| Round | Total | Pass | Fail |
|---|---:|---:|---:|
| Earlier baseline | 79 | 79 | 0 |
| Latest main before fixes | 135 | 132 | 3 |
| After regression fixes | 136 | 136 | 0 |
| Final offline suite with CLI smoke tests | 139 | 139 | 0 |

## Fixes

1. Centralize existing execution plan/result table initialization in the transactional workflow schema bootstrap. Manual workflow recovery and cancellation can now run before any ExecutionRunner is constructed; existing tables are retained by `CREATE TABLE IF NOT EXISTS`. No destructive database migration.
2. Update outdated supervisor installer test to validate the policy-rendered contract, preserving exact source comparison for other roles and checking the expected allowlist size.
3. Align manual recovery expectations with the terminal interrupted-work safety policy: no automatic retry; verify lease removal, writer blocking and refusal to use the manual interface for a native execution claim.
4. Add actual local CLI smoke tests for OpenCode, Claude Code and Cursor installation variants. Verify planning and persistence, dry-run check status, local metadata commands, refusal to launch without a reviewed external isolation launcher, and terminal cancellation. No native client or live sandbox is invoked.

## Remaining scope

Phase 21 is deferred by the owner, not completed. Offline stabilization is limited to the regression fixes, local checks and documentation in this change. The reference cloud/sandbox policies, live termination, real native model behavior, provider usage/billing, actual external shipping/email and platform security require independent validation before their respective live features can be enabled. See `known-limitations.md`. No npm release, signed tag or GitHub release is prepared by this change.
