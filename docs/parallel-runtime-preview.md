# Batch 02 — Parallel runtime implementation preview

Baseline: published tree `c89bb916c82d89e1f2cf7cf7796ce09093ca917e` (main commit `46b2855239c1f1284e20037d620d692ed3086aa7`). Development only; no live shipping.

The CLI's `execution run WORK --confirm-isolated --parallel 2` now selects independent ready tasks, atomically claims a homogeneous reader or writer batch, creates separate source copies, invokes workers concurrently, validates observed changes, and integrates scoped file patches in the controller. No result or handoff passes before batch integration. Serial execution remains the default when `--parallel` is omitted. The default proposed DAG still sequences writer roles; independent writer tasks require an explicitly reviewed DAG. The current workflow role gate is not independent command verification (Phase 08 remains pending).

## External isolation prerequisite

`parallelLauncher` must be an absolute executable path outside the target project, explicitly reviewed and installed by the operator. Set `isolationVerified: true` only after validating that launcher. `maxConcurrentWriters` may be 1 or 2. `maxConcurrentAgents` is optional (1–4); the current CLI parallel argument caps it at 2. The runner refuses parallel mode without the launcher; it does not silently use an unsandboxed process or pretend serial work is parallel.

Launcher contract: `launcher --workspace ABSOLUTE_CHECKOUT -- CLIENT ARG...`. The launcher must enforce filesystem/process/network isolation, expose only the provided checkout and necessary approved client runtime, and prevent access to original source, other workspaces, controller state, host credentials, and external operations outside approved provider use. It must map the workspace, resolve the client in that environment, return the client's stdout/exit status, and ensure worker descendants terminate. It receives a minimal environment, not the controller's full environment. No launcher implementation or isolation attestation is bundled. Copies and flags alone are **not** a sandbox. Native client support is unverified.

Worker checkout excludes top-level `.git`, `.ai-agents`, `work`, and `node_modules`; minimal development policy is created separately. Dependencies must be supplied by the isolated environment where appropriate. Existing source snapshot bounds and credential-file refusal still apply; they do not guarantee secret detection. Do not use a checkout containing sensitive material. Exclusive controller/operator access to the project during execution is required.

## Integration and recovery

Supports regular file modifications and additions within existing safe directories and exact approved paths. No deletion, directory creation, automatic merge, or forced overwrite. Validate whole batch before writing, compare base snapshot, preserve existing file backups, journal intent and each applied file, then check final digest. Each file uses a same-directory temporary file; this is not a filesystem/SQLite atomic multi-file transaction. If execution or apply is uncertain, retain claims/workspaces/journal and stop. Manually reconcile partially applied paths and review backups before `execution recover-parallel WORK TASK --confirmed-stopped`. After all claims are recovered and the actual checkout/journal/backups have been reviewed, use `execution reconcile-parallel WORK --confirmed-stopped-and-reviewed` to release the persistent batch guard. Cleanup is refused for unresolved batches; retain recovery records until reviewed. No automatic retry of a failed writer wave. The `verified` scheduler state is still not a release-readiness certificate.

## Status

Code implementation only; automated tests, native clients, concurrent timing, external isolation, crash recovery and integration safety have not been executed in this pass, as requested. Remaining: bundled/verified launcher, broader patch operations, atomic/reconciled batch publication and recovery, Phase 08 independent verification, and complete regression/integration testing.
