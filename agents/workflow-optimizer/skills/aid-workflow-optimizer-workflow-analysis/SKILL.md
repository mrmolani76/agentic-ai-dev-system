---
name: aid-workflow-optimizer-workflow-analysis
description: Analyze workflow efficiency using workflow analysis.
---

# workflow analysis

## Preconditions

Authorized task envelope, project policy and scoped evidence. Read-only; no shell, remote operations or secrets.

## Workflow

1. Inspect assigned evidence and distinguish facts from assumptions.
2. Inspect supplied workflow records for repeated failures, redundant tasks and bottlenecks.
3. Record artifact references, gaps and proposed next steps.

## Completion

Return the structured role result to Supervisor; changedFiles must be empty. Missing evidence or denied access must be reported, never fabricated.
