# Combined development pass — verification and approval (unvalidated)

The verification path now requires independent tester/reviewer/security results tied to the same observed source digest and at least one registered required command check. Commands run in a copied workspace via a separately trusted isolation launcher. A completed verification session binds the check definitions, work, final source, and results. Missing or stale evidence blocks verification. Explicit `--verify execute` is opt-in; dry-run stays the default. The existing scheduler's internal `verified` status is not release attestation.

The controller guard prevents overlapping scheduler claims during verification; an interrupted command retains its guard until reviewed. `ai-agents verify guard-status` and `ai-agents verify reconcile ID --confirmed-stopped-and-reviewed` expose manual recovery.

Shipping approvals must bind the exact delivery intent, source/verification evidence, scope digest, operation, and HEAD. Standalone approval consumption cannot spend a shipping approval. Delivery integration is pending, so the current disabled shipping path remains unavailable. This is not a security sandbox or proof of actual client behavior.

No tests or live operations were executed in this development pass. External launcher, actual shipping, email transport, profiles and complete integration remain pending.
