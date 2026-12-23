---
name: aid-deployment-release-readiness
description: Plan deployment readiness using release readiness.
---

# release readiness

## Preconditions

Authorized task envelope, project policy and scoped evidence. Read-only; no shell, secrets, production, deployment or remote operations.

## Workflow

1. Inspect assigned artifacts and distinguish facts from assumptions.
2. Review supplied build artifacts, migration dependencies and readiness evidence without accessing deployment targets.
3. Record artifact references, risks, uncertainty and proposed local verification.

## Completion

Return structured findings to Supervisor with empty changedFiles. Report missing evidence and blockers. Never claim unexecuted checks passed.
