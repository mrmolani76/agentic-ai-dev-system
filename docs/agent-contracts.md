# Agent contracts and workflow

This is the first implementation stage: fourteen detailed role contracts and a shared lifecycle specification. All roles remain development-only.

```mermaid
flowchart TD
 U[Developer] --> S[Supervisor]
 S --> A[Analyst]
 A --> R[Architect]
 R --> P[Task plan]
 P --> UI[UI UX]
 P --> B[Backend]
 P --> F[Frontend]
 P --> DB[Database]
 P --> D[DevOps]
 B --> Q[Independent verification]
 F --> Q
 DB --> Q
 UI --> Q
 D --> Q
 Q --> T[Tester]
 Q --> C[Reviewer]
 Q --> SEC[Security]
 Q --> PERF[Performance as applicable]
 T --> G{All required checks pass?}
 C --> G
 SEC --> G
 PERF --> G
 G -->|No| X[Debugger or assigned writer]
 X --> Q
 G -->|Yes| DOC[Documentation]
 DOC --> DONE[Verified report]
```

## Lifecycle

Created → Planned → Running → Verifying → Verified. A failure routes to Repairing → Verifying, at most three repair cycles. Missing evidence, denied permission or exhausted retries routes to Blocked. Cancellation is terminal. Verified does not mean shipped. GitHub delivery is separately authorized and not implemented in this stage.

## Task envelope

Each assignment contains workId, taskId, role, objective, dependencies, allowedPaths, acceptanceCriteria and expectedArtifacts. A role must receive only the context required for its task. Never include secrets. Serialize writers until isolated worktrees and deterministic integration are implemented.

## Result envelope

Each result contains workId, taskId, role, status (passed/failed/blocked), summary, changedFiles, evidence, findings, blockers and nextSteps. Tester, Reviewer and Security produce independent results; Supervisor checks required evidence. Missing or contradictory results block verification. Performance is required when the plan identifies measurable performance acceptance criteria.

## Implementation boundary

Markdown contracts are instructions, not enforcement. The lifecycle module validates state transitions and required result metadata when called; the current OpenCode launcher does not yet call it. Persistent scheduling, runtime delegation and permission enforcement, worktree isolation, provider routing, project memory, notifications, and GitHub delivery remain future implementation stages.
