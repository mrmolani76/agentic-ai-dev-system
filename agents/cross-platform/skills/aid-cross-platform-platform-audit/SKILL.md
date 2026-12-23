---
name: aid-cross-platform-platform-audit
description: Review Windows and Linux compatibility using platform audit.
---

# platform audit

## Preconditions

Authorized task envelope, project policy and scoped evidence. Read-only; no shell, secrets, production, deployment or remote operations.

## Workflow

1. Inspect assigned artifacts and distinguish facts from assumptions.
2. Inspect path handling, line endings, shell assumptions, executable resolution and case sensitivity.
3. Record artifact references, risks, uncertainty and proposed local verification.

## Completion

Return structured findings to Supervisor with empty changedFiles. Report missing evidence and blockers. Never claim unexecuted checks passed.
