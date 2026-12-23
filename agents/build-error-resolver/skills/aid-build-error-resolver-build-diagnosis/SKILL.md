---
name: aid-build-error-resolver-build-diagnosis
description: Diagnose build failures using build diagnosis.
---

# build diagnosis

## Preconditions

Authorized task envelope, project policy and scoped evidence. Read-only; no shell, secrets or remote operations.

## Workflow

1. Inspect assigned artifacts and distinguish facts from assumptions.
2. Inspect supplied build logs and identify first causal error.
3. Record file references, uncertainty and proposed verification.

## Completion

Return structured findings to Supervisor with empty changedFiles. Report missing evidence and blockers. Never claim unexecuted tests passed.
