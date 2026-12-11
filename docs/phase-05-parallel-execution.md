# Phase 05 — Advanced Parallel Execution (preview)

Modules: `core/parallel/{locks,workspace,scheduler,integrator,recovery}.mjs`. Schema via `core/migrations/schema.mjs`.

```sh
ai-agents execution run WORK --confirm-isolated --parallel 2
ai-agents execution workers WORK
ai-agents execution cleanup WORK
ai-agents execution integration WORK
```

Default remains serial (`maxConcurrentWriters: 1`). Parallel writers require `isolationVerified: true` and `maxConcurrentWriters: 2` in `.ai-agents/project.json`. External isolation is still required; this layer is not a sandbox.
