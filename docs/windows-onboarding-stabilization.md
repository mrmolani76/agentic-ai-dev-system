# Windows and automatic onboarding stabilization

## Behavior

- Custom role rendering and Codex, Claude and Cursor adapter rendering normalize CRLF to LF in the input string before parsing frontmatter. The supervisor renderer already normalizes CRLF. Existing source files and unrelated project files are not rewritten. Managed-file collision and hash checks remain unchanged; a previously installed, locally modified managed file still requires review.
- `ai-agents onboard plan` now uses the same bounded module discovery as `ai-agents start` when no `--module` options are supplied. Explicit `--module` selections remain authoritative. Root and discovered application modules are inspected individually for package managers, lockfiles and check working directories. Discovery warnings are included in the plan's review notes; incomplete discovery requires manual review. The plan remains read-only and does not authorize execution. Existing rules and lockfiles remain untouched. Explicit module selections cannot enter `.codex` or `.agents`.
- Directory-link regression fixtures use a junction on Windows and a directory symlink elsewhere. The installer and onboarding rejection assertions still apply to the actual linked destination. The test helper verifies that `lstat` identifies the fixture as a symbolic link. A real file symlink is still required for its separate regression test; a hard link has its own independent regression test. If Windows returns EPERM or EACCES while creating a link, the test fails with a `BLOCKED` diagnostic; it is not reported as passed. Verify filesystem support and authorized symlink creation privileges before retrying. This is a fixture portability change, not a relaxation of installer security or proof that Windows installation is supported.

## Verification

Run from the framework root using Node.js 22.13 or newer:

```sh
node --test tests/pass2-compatibility.test.mjs
node --test tests/install.test.mjs tests/onboarding.test.mjs
npm test
```

The focused compatibility tests were run against hash-verified source files in an isolated Linux copy using Node.js 22.16.0: 9 passed, 0 failed, 0 skipped. A complete checkout was unavailable in that environment, so the full installer/onboarding tests, complete framework suite, native Windows junction/EPERM tests, and native Codex loading/execution remain unverified. Do not run application checks or migrations against an existing database.

## Remaining gates

- Review the patch against the full framework checkout, run the complete suite on Linux and Windows, and verify native Codex behavior with reviewed isolation.
- Nested profile check registration/execution, runtime-state Git exclusion, and installer update/rollback on Windows need separate verification.
- Mountain Tourism's kanban shell-script LF policy belongs in the application repository, not in this framework patch.
