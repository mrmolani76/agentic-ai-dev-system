# Final development gap review — pre-Phase 20

Baseline: main `b37d481e0b92239c02f33391ba874e1aec68f35d`. This patch is untested. It connects the Phase 18 reviewed command repair to the main pipeline and separates check exit evidence from scope/artifact/snapshot failures. Legacy generic failed runs must be rerun and reviewed rather than used as repair evidence.

After an eligible failed independent check, review the exact run ID and approved source-only repair paths. Use:

```
ai-agents pipeline repair-command WORK PATHS.json CHECK_RUN --confirmed-isolated-and-failure-reviewed
```

The existing persistent repair budget, current snapshot and gate checks, explicit scope and fresh verification still apply. This is deliberately not an automatic invocation on every failed check. No commits, pushes, live notifications or release publication are triggered by this command.

## Open work before declaring development complete

- Provider gateway is a narrow reference implementation; supported Cursor transport and actual Claude/OpenCode provider compatibility need independent review. No unrestricted network fallback.
- Cooperative draining and diagnostic leases do not forcibly terminate workers. Safe database replacement requires manual reconciliation of approvals and remote effects. General migration transforms and fully crash-durable installer semantics are not implemented.
- Command repair remains one reviewed attempt per invocation/history; repeated command-failure repair, recursive directory deletion and shared new-directory integration are not enabled.
- Release controllers require separate approval; package remains private. Release assets, registry authentication and live publication are unvalidated. Actual publication is not authorized by this patch.
- Phase 20: functional regression, including installer, workflow, cancellation, migrations, integrations, routing, approval and publication negative cases; Phase 21: real-client and sandbox validation using separately authorized synthetic fixtures/credentials; Phase 22: fix findings and review release readiness. Do not equate implementation coverage with verified completion.

No test was executed during this development pass.
