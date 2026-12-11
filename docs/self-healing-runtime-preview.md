# Batch 03 — Scoped automatic repair and gate retesting (preview)

Baseline: main `79bd79d14699990d993b3bb68bf511add0d11c68`, tree `4d2a2dd256c6d87c0f9e58cecf4b0dcddce3e05a`.

## Operator interface

Supply a reviewed JSON array of exact source file paths in a file outside the target checkout (for example, `["src/service.mjs"]`). These paths must already be allowed by the reviewed original writer plan. Only invoke on a disposable, exclusively controlled development checkout. Use the external isolation launcher described in `parallel-runtime-preview.md`; the implementation refuses automatic repair without it.

```sh
ai-agents execution run WORK-ID --confirm-isolated --parallel 1 --auto-repair-scope /operator/repair-scope.json
ai-agents repair auto WORK-ID --confirm-isolated --scope /operator/repair-scope.json
ai-agents repair status WORK-ID
ai-agents repair reconcile WORK-ID --confirmed-stopped-and-reviewed
```

The first command can initiate repair automatically after a known eligible gate failure. The second starts the bounded repair chain for a previously failed work. Existing manual repair commands remain available for legacy work, except when an automatic chain already exists. Do not run competing controllers or edit the checkout during the chain.

## Contract

- Eligible: a valid, observed failed tester/reviewer response with evidence, no unresolved blockers, and a matching source snapshot. All non-final-gate work must have passed. Security, permission, uncertain process, scope, state integrity, and failed writer cases stop for human review. Older work without snapshot evidence must not be auto-repaired.
- Repair uses a fresh child plan, one scoped debugger writer and fresh copies of all original final tester/reviewer/security gates. Exact paths are a subset of the reviewed parent writer scope. Common test, build/config and dependency files are conservatively refused; the operator must review the semantic scope and the isolation launcher. The path filter is not a complete semantic guarantee against weakening checks.
- The child uses the isolated workspace runtime with capacity one. It never retries a failed writer automatically; after a known valid read-only gate failure on the integrated snapshot, it can start another child within the same original work's maxRetries (0–3) budget. Child gates themselves have zero automatic retries. Failed read-only parallel responses now preserve their validated failure evidence instead of always being replaced with a generic block. A malformed/unsafe batch still blocks without integration.
- Child plan creation, repair attempt reservation and linkage are atomic in SQLite; the repair invalidates previous parent check evidence. Original failure records are immutable. Child IDs and results remain visible through repair status and normal work tracking. A running repair record is a recovery barrier to another automatic chain. On interruption inspect child, recover any active claims and reconcile the batch first, then explicitly reconcile the original repair. Reconciliation closes it as operator-blocked, does not roll back source files or allow automatic restart.
- All successful child gates must attest to the same audited source digest. A successful chain returns `verification-pending`, not fully verified. Original work remains blocked; child scheduler state may be `verified` but is not independent command verification. Actual registered test commands, observed exit evidence and approval binding are Phase 08/09 work. No GitHub delivery or notifications are launched by repair.
- No bundled external launcher or native-client attestation is provided. The existing source snapshot excludes controller state and dependency directories. Exclusive access remains an operator prerequisite, not a project-wide lock spanning the entire chain. Do not treat the path or source audit as a sandbox.

## Status

Implementation preview only. No automated tests, client launches, registered checks, isolation validation or recovery drills executed in this pass. Review and test before use. Remaining: external isolation launcher, independent revision-bound verification/command retest integration, stronger cross-controller exclusion and recovery, live client testing.
