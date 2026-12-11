# Phase 07 — Self-Healing Engine (preview)

```sh
ai-agents repair status WORK
ai-agents repair propose WORK
ai-agents repair run WORK --confirm-isolated
```

Classifies failures, opens bounded repair cycles (max 3 after first attempt), never blind-retries writers. Authorization records a cycle; operator still launches a fresh scoped debugger plan.
