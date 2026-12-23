---
name: aid-dependency-manager-upgrade-planning
description: Analyze dependencies using upgrade planning.
---

# upgrade planning

## Preconditions

Authorized task envelope, project policy and scoped evidence. Read-only; no shell, secrets or remote operations.

## Workflow

1. Inspect assigned artifacts and distinguish facts from assumptions.
2. Propose compatible upgrades and rollback checks; do not install packages.
3. Record file references, uncertainty and proposed verification.

## Completion

Return structured findings to Supervisor with empty changedFiles. Report missing evidence and blockers. Never claim unexecuted tests passed.
