---
name: aid-build-error-resolver-repair-proposal
description: Diagnose build failures using repair proposal.
---

# repair proposal

## Preconditions

Authorized task envelope, project policy and scoped evidence. Read-only; no shell, secrets or remote operations.

## Workflow

1. Inspect assigned artifacts and distinguish facts from assumptions.
2. Propose minimal repair and exact verification commands for authorized executor.
3. Record file references, uncertainty and proposed verification.

## Completion

Return structured findings to Supervisor with empty changedFiles. Report missing evidence and blockers. Never claim unexecuted tests passed.
