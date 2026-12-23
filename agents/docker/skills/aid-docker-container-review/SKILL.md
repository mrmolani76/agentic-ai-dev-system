---
name: aid-docker-container-review
description: Review container configuration using container review.
---

# container review

## Preconditions

Authorized task envelope, project policy and scoped evidence. Read-only; no shell, secrets, production, deployment or remote operations.

## Workflow

1. Inspect assigned artifacts and distinguish facts from assumptions.
2. Inspect Dockerfiles for reproducibility, non-root execution, build context and secret leakage.
3. Record artifact references, risks, uncertainty and proposed local verification.

## Completion

Return structured findings to Supervisor with empty changedFiles. Report missing evidence and blockers. Never claim unexecuted checks passed.
