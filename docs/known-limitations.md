# Known limitations

- Parallel writers default to serial (`maxConcurrentWriters: 1`). Writers >1 require `isolationVerified: true` and still rely on external isolation — Git worktrees are not a sandbox.
- Verification and repair modules record plans/authorization; they do not claim independent live test evidence until operators run checks.
- Delivery execute refuses when `githubShipping` is false (default). PR/merge/branch deletion remain hard-disabled.
- Notifications default to dry-run/mock transport.
- Model routing is deterministic from configured profiles; no provider billing attestation.
- Technology profiles suggest candidate commands only; they never raise authority.
- Phase 14 live client matrix cells are **not run**.
