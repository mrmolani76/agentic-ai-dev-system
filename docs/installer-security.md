# Installer security and runtime-state protection (Pass 3)

## Before onboarding, init or update

In a Git checkout, the installer now requires the target to be the checkout root and `.ai-agents/` to be ignored and untracked. It uses local read-only `git rev-parse`, `git ls-files` and `git check-ignore` calls with inherited `GIT_*` environment overrides removed. It does not rewrite `.gitignore`, local excludes, the index, project configuration or Git history. Non-Git projects retain the existing installation behavior. Git errors, nested roots and unsafe `.git` markers block installation rather than bypassing the check. The preview has the same prerequisite as init and update.

Review existing ignore rules with `git check-ignore -v --no-index -- .ai-agents/` and inspect tracked runtime paths using `git ls-files -- .ai-agents`. If needed, manually add `/.ai-agents/` to a reviewed ignore file or local exclude. A local exclude may be shared by worktrees. Do not remove tracked state or rewrite history without separate approval. This is a preflight, not continuous monitoring or protection against deliberate `git add -f`, subsequent configuration changes, or data already committed to history. Runtime outputs outside `.ai-agents/` still need operator review; this pass does not change `work/` handling.

## Scope and managed files

Writer path validation additionally rejects `.codex/` and `.agents/` at any depth, wildcard characters, Windows-reserved device names and trailing dots/spaces. Existing protection of secrets and controller directories remains in place. Normal Nuxt dynamic-route names such as `[id].vue` remain valid. These lexical checks supplement the existing snapshot and filesystem validation, not an OS sandbox or complete Windows path-alias defense.

The installer validates managed-file manifest paths against its own allowlist and requires SHA-256 digests before using them. Runtime configuration and journal entries are not valid managed-agent manifest entries. Status reads managed regular single-link files only, rejecting symlinks, hard links and oversized files instead of following them. Existing unmanaged files and Codex's external `AGENTS.md` are not adopted or overwritten by this check.

## Rollback

Transaction preview and application validate per-file (4 MiB), entry-count (2,000), and journal (64 MiB) limits. Recovery validates all journal entries, canonical base64 backups, and version-2 backup hashes before changing files. Legacy version-1 journals have no backup checksum; review their provenance manually. Corrupt or unsupported journals and conflicting user edits block recovery and retain the journal. POSIX mode-only edits also block rollback. The rollback rechecks each target before restoring bytes or removing newly created managed files. It requires an exclusive checkout; it is not a universal atomic filesystem transaction. Windows chmod, junctions, interrupted renames, hard-link support and power-loss behavior require separate platform verification. Recovery does not require the ignore guard to pass, so an already-interrupted installer can be reconciled before fixing ignore rules.

## Verification and remaining gates

Run `node --test tests/start-proposal.test.mjs tests/pass2-compatibility.test.mjs tests/pass3-security.test.mjs` and then `npm test` from the full framework checkout on supported platforms. The focused suite passed on Linux/Node.js 22.16.0 in a partial source copy with branch-matching original source files: 33 tests passed, none failed or skipped (15 new Pass 3 tests). Full framework suite, native Codex runtime, real Windows installation and rollback, concurrent filesystem changes and end-to-end Mountain Tourism integration remain unverified. Do not run generated plans, application migrations, external delivery or live tests without separate review.
