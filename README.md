# Agentic AI Dev System (v0.4.0)

Development-only reusable agent framework for OpenCode, Claude Code, Cursor, and a separately reviewed Codex adapter. Fourteen core roles, SQLite workflow/execution (Phases 01–04), plus local preview modules for Phases 05–14 (parallel, memory, repair, verification, approvals, delivery, notifications, model routing, technology profiles). No production credentials or Cloudflare integration.

## Install

Use **Node.js 22.13+** for the supported framework and workflow runtime. From this source repository:

```sh
npm link
cd /path/to/your/project
ai-agents init
ai-agents list
ai-agents status
ai-agents start "Analyze this project and propose the next development task"
```

`start` **proposes** a reviewed execution plan (JSON); it does not launch untracked agents. Register and run with `ai-agents execution create` / `execution run WORK --confirm-isolated` after reviewing writer paths.

`init` installs namespaced `aid-*` agents for the selected variant (`opencode` default, or `--variant claude|cursor|codex`). Codex installs `.codex/agents/*.toml` and `.agents/skills/`; it requires an existing `AGENTS.md` and never writes that file. Project configuration lives in `.ai-agents/project.json`. Keep `.ai-agents/` and generated `work/` local. Permission rules are not an OS sandbox.

## Additional commands (Phases 05–14 preview)

```sh
ai-agents memory|repair|verify|approval|delivery|notify|models|profiles …
ai-agents execution run WORK --confirm-isolated [--parallel N]
```

Defaults stay fail-closed: one writer, `githubShipping: false`, notification dry-run/mock, no live client smoke claimed. See `docs/phase-05-parallel-execution.md` through `docs/phase-14-integration.md` and `docs/known-limitations.md`.

## Updates

Pull an approved release in this central clone, then `ai-agents update` from the target project. The updater refuses locally modified managed agents. Transactional rollback remains limited.

## Extend

The updater preserves unmanaged native agents. Use the reviewed read-only custom specialization manifests and explicit delegation policy described in [Phase 15](docs/phase-15-native-agents.md); arbitrary native agents are not automatically registered with the scheduler.

## Current limits

Native client/provider end-to-end attestation, live GitHub push, and live email are not claimed. Parallel writers require explicit isolation attestation. See `docs/roadmap.md` and `docs/PENDING_PHASES_MASTER_ROADMAP.md`.

## Tests

```sh
npm test
```

Requires Node 22.13+ for SQLite-backed suites.

### Current development preview

See [remaining development pass](docs/remaining-development-pass.md) for the integrated pipeline, approved delivery, optional local MTA, profile review, offline launcher, installer recovery and signed-tag creation and separately approved remote publication commands. Node.js 22.13+ is required. All live paths remain unvalidated; do not treat this preview as release-ready.

See [custom role and recovery preview](docs/custom-role-recovery-preview.md) for the read-only custom specialization manifests, scheduler delegation policy, terminal cancellation and transactional additive schema bootstrap. Native runtime behavior remains unvalidated.

### Offline stabilization

The offline regression suite passed 139/139 tests on Node.js 22.16.0, including local CLI smoke tests for all three installation variants. See [offline stabilization](docs/offline-stabilization.md), [known limitations](docs/known-limitations.md) and [release readiness](docs/release-readiness.md). Live integration is deferred, not passed. No production, live provider, email or release operation is authorized by this result.

### Prepare an existing framework for integration

Before `init` or `update`, use the read-only `ai-agents onboard plan --variant claude` (or `opencode` / `cursor` / `codex`). For a multi-module project, add `--module backend --module frontend` using actual relative module paths. When multiple lockfiles exist, choose one explicitly with `--package-manager pnpm` or another detected manager; onboarding preserves all lockfiles. It previews installer changes, reports existing-rule collisions and proposes framework checks for review; it does not install or launch anything. See [framework onboarding](docs/framework-onboarding.md).
