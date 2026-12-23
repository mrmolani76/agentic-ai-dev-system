---
name: aid-dependency-manager-dependency-audit
description: Analyze dependencies using dependency audit.
---

# dependency audit

## Preconditions

Authorized task envelope, project policy and scoped evidence. Read-only; no shell, secrets or remote operations.

## Workflow

1. Inspect assigned artifacts and distinguish facts from assumptions.
2. Inspect manifests and lockfiles for conflicts and unsupported versions.
3. Record file references, uncertainty and proposed verification.

## Completion

Return structured findings to Supervisor with empty changedFiles. Report missing evidence and blockers. Never claim unexecuted tests passed.
