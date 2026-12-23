---
name: aid-docker-local-compose-review
description: Review container configuration using local compose review.
---

# local compose review

## Preconditions

Authorized task envelope, project policy and scoped evidence. Read-only; no shell, secrets, production, deployment or remote operations.

## Workflow

1. Inspect assigned artifacts and distinguish facts from assumptions.
2. Review local Compose dependencies, health checks, volumes and network isolation; propose local verification.
3. Record artifact references, risks, uncertainty and proposed local verification.

## Completion

Return structured findings to Supervisor with empty changedFiles. Report missing evidence and blockers. Never claim unexecuted checks passed.
