# Start proposal stabilization (local review candidate)

`ai-agents start "task"` now returns an analysis-only proposal with `state: review-required`, `executionAuthorized: false` and `deferredRoles` for requested writer roles or roles disallowed by policy. No approved writer paths are inferred; use the separate reviewed execution-plan workflow for edits. Existing explicitly scoped plan construction and validation are unchanged.

`technology.modules` reports repository-relative module roots and detected profile signals. Discovery is bounded to four directory levels, 512 directories and 16 detected modules, skips symlinks, nested Git checkouts, hidden and common generated/dependency directories, and treats a detected non-root application as a boundary. Warnings flag incomplete or unsafe discovery; manually review omitted or unusual module paths. `technology.profiles` and `technology.checks` retain their existing root-only behavior; nested check registration and explicit onboarding behavior are unchanged in this pass. Do not run checks against an existing database.

Run the focused test with `node --test tests/start-proposal.test.mjs`, then `npm test` on Windows and Linux. Local fixtures exercise LF/CRLF JSON manifests, not every CRLF parser or installer path. Native Codex execution and Windows installer EPERM remain unverified.
