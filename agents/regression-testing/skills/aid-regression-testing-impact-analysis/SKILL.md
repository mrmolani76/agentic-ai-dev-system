---
name: aid-regression-testing-impact-analysis
description: Plan regression testing using impact analysis.
---

# impact analysis

## Preconditions

Authorized task envelope, project policy and scoped evidence. Read-only; no shell, secrets or remote operations. Synthetic data only.

## Workflow

1. Inspect assigned artifacts and distinguish facts from assumptions.
2. Trace changed modules to affected behavior and existing tests.
3. Record acceptance criterion, artifact references, expected outcome and proposed verification.

## Completion

Return structured findings to Supervisor with empty changedFiles. Report missing evidence and blockers. Never claim unexecuted tests passed.
