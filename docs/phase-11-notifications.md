# Phase 11 — Email Notification Engine (preview)

```sh
ai-agents notify prefer PREF.json
ai-agents notify enqueue EVENT.json
ai-agents notify status WORK
ai-agents notify preview ID
ai-agents notify dispatch
```

Allowlisted recipients only. `dispatch` defaults to dry-run; `--execute` uses mock transport unless a live transport is explicitly configured (not included).
