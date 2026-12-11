# Roadmap

1. Foundation: 14 core agents, namespaced install/update, CLI, project settings, tests.
2. Durable task engine: SQLite with per-project namespaces, work IDs, dependency graph, leases, retries, cancellation and recovery.
3. Execution: OpenCode adapter with structured results; separate Git worktrees per writer, concurrency limits, deterministic merge/conflict handling, independent quality gates.
4. Extensibility: agent registry with versioned custom role manifests, explicit delegation allowlists, compatibility checks, model/provider routing, usage budgets.
5. Release management: signed/versioned releases, transactional update/rollback and migration tooling.
6. GitHub and notifications: per-repo authorization, protected branches, CI verification, optional authorized PR/auto-merge/cleanup; email via external secrets. No shipping until explicit opt-in and implementation tests.
7. End-to-end verification on two disposable sample projects. No production access; Cloudflare is optional future work, requiring separate authorization.
