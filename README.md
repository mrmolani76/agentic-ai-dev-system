# Agentic AI Dev System (v0.4.0)

Development-only reusable agent framework for OpenCode, Claude Code, and Cursor. Fourteen core roles, SQLite workflow/execution (Phases 01–04), plus local preview modules for Phases 05–14 (parallel, memory, repair, verification, approvals, delivery, notifications, model routing, technology profiles). No production credentials or Cloudflare integration.

## Install

Installer works on Node.js 20+. Workflow/SQLite commands need **Node.js 22.13+**. From this source repository:

```sh
npm link
cd /path/to/your/project
ai-agents init
ai-agents list
ai-agents status
ai-agents start "Analyze this project and propose the next development task"
```

`start` **proposes** a reviewed execution plan (JSON); it does not launch untracked agents. Register and run with `ai-agents execution create` / `execution run WORK --confirm-isolated` after reviewing writer paths.

`init` installs namespaced `aid-*` agents for the selected variant (`opencode` default, or `--variant claude|cursor`). Project configuration lives in `.ai-agents/project.json`. Keep `.ai-agents/` and generated `work/` local. Permission rules are not an OS sandbox.

## Additional commands (Phases 05–14 preview)

```sh
ai-agents memory|repair|verify|approval|delivery|notify|models|profiles …
ai-agents execution run WORK --confirm-isolated [--parallel N]
```

Defaults stay fail-closed: one writer, `githubShipping: false`, notification dry-run/mock, no live client smoke claimed. See `docs/phase-05-parallel-execution.md` through `docs/phase-14-integration.md` and `docs/known-limitations.md`.

## Updates

Pull an approved release in this central clone, then `ai-agents update` from the target project. The updater refuses locally modified managed agents. Transactional rollback remains limited.

## Extend

Add custom agents under the target project's native agents directory. The updater does not manage non-`aid-*` files. Extend the supervisor allowlist explicitly for custom roles.

## Current limits

Native client/provider end-to-end attestation, live GitHub push, and live email are not claimed. Parallel writers require explicit isolation attestation. See `docs/roadmap.md` and `docs/PENDING_PHASES_MASTER_ROADMAP.md`.

## Tests

```sh
npm test
```

Requires Node 22.13+ for SQLite-backed suites.

### Current development preview

See [remaining development pass](docs/remaining-development-pass.md) for the integrated pipeline, approved delivery, optional local MTA, profile review, offline launcher, installer recovery and signed-tag creation and separately approved remote publication commands. Node.js 22.13+ is required. All live paths remain unvalidated; do not treat this preview as release-ready.

See [custom role and recovery preview](docs/custom-role-recovery-preview.md) for the read-only custom specialization manifests, scheduler delegation policy, terminal cancellation and transactional additive schema bootstrap. These changes are unvalidated.
