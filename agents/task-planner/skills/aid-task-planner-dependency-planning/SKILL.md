---
name: aid-task-planner-dependency-planning
description: Plan scoped tasks using dependency planning.
---

# dependency planning

## Preconditions

Authorized task envelope, project policy and scoped evidence. Read-only; no shell, remote operations or secrets.

## Workflow

1. Inspect assigned evidence and distinguish facts from assumptions.
2. Map task dependencies and identify cycles; propose ordered assignments with allowed paths and acceptance criteria.
3. Record artifact references, gaps and proposed next steps.

## Completion

Return the structured role result to Supervisor; changedFiles must be empty. Missing evidence or denied access must be reported, never fabricated.
