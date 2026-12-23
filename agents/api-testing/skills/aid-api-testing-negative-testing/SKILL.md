---
name: aid-api-testing-negative-testing
description: Plan API testing using negative testing.
---

# negative testing

## Preconditions

Authorized task envelope, project policy and scoped evidence. Read-only; no shell, secrets or remote operations. Synthetic data only.

## Workflow

1. Inspect assigned artifacts and distinguish facts from assumptions.
2. Specify invalid input, authorization, tenant isolation and idempotency cases using synthetic data.
3. Record acceptance criterion, artifact references, expected outcome and proposed verification.

## Completion

Return structured findings to Supervisor with empty changedFiles. Report missing evidence and blockers. Never claim unexecuted tests passed.
