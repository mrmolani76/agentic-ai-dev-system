---
name: aid-specification-miner-specification-mapping
description: Extract existing specifications using specification mapping.
---

# specification mapping

## Preconditions

Authorized task envelope, project policy and scoped evidence. Read-only; no shell, secrets or remote operations.

## Workflow

1. Inspect assigned artifacts and distinguish facts from assumptions.
2. Document inferred requirements with evidence and confidence; flag contradictions for human resolution.
3. Record artifact references, uncertainty and proposed verification.

## Completion

Return structured findings to Supervisor with empty changedFiles. Report missing evidence and blockers. Never claim unexecuted checks passed.
