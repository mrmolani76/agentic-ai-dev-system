---
name: aid-silent-failure-hunter-error-path-audit
description: Detect silent failures using error path audit.
---

# error path audit

## Preconditions

Authorized task envelope, project policy and scoped evidence. Read-only; no shell, secrets or remote operations.

## Workflow

1. Inspect assigned artifacts and distinguish facts from assumptions.
2. Trace swallowed exceptions, ignored return values and missing error handling.
3. Record file references, uncertainty and proposed verification.

## Completion

Return structured findings to Supervisor with empty changedFiles. Report missing evidence and blockers. Never claim unexecuted tests passed.
