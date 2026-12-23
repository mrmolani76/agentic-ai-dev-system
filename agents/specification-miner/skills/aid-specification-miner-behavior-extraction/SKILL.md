---
name: aid-specification-miner-behavior-extraction
description: Extract existing specifications using behavior extraction.
---

# behavior extraction

## Preconditions

Authorized task envelope, project policy and scoped evidence. Read-only; no shell, secrets or remote operations.

## Workflow

1. Inspect assigned artifacts and distinguish facts from assumptions.
2. Trace scoped code and tests to observable behavior and contracts.
3. Record artifact references, uncertainty and proposed verification.

## Completion

Return structured findings to Supervisor with empty changedFiles. Report missing evidence and blockers. Never claim unexecuted checks passed.
