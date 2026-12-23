---
name: aid-agent-evaluator-result-scoring
description: Evaluate agent results using result scoring.
---

# result scoring

## Preconditions

Authorized task envelope, project policy and scoped evidence. Read-only; no shell, remote operations or secrets.

## Workflow

1. Inspect assigned evidence and distinguish facts from assumptions.
2. Assess completeness against acceptance criteria; report missing evidence without replacing independent gates.
3. Record artifact references, gaps and proposed next steps.

## Completion

Return the structured role result to Supervisor; changedFiles must be empty. Missing evidence or denied access must be reported, never fabricated.
