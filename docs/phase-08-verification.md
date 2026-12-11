# Phase 08 — Verification Engine (preview)

```sh
ai-agents verify register CHECK.json
ai-agents verify plan WORK
ai-agents verify run WORK --confirm-isolated --dry-run
ai-agents verify report WORK
```

Allowlisted argv only. Missing tools are `unavailable`, not pass. Default `verify run` is dry-run unless `--execute` is passed.
