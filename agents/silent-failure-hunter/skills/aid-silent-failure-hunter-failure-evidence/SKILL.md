---
name: aid-silent-failure-hunter-failure-evidence
description: Detect silent failures using failure evidence.
---

# failure evidence

## Preconditions

Authorized task envelope, project policy and scoped evidence. Read-only; no shell, secrets or remote operations.

## Workflow

1. Inspect assigned artifacts and distinguish facts from assumptions.
2. Document reproducible failure hypotheses and targeted tests.
3. Record file references, uncertainty and proposed verification.

## Completion

Return structured findings to Supervisor with empty changedFiles. Report missing evidence and blockers. Never claim unexecuted tests passed.
