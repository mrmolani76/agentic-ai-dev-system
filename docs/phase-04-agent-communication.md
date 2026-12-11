# Phase 04 — Agent Communication System

Baseline: `3afdb41a2ba64a94c016b20d6018c074c699e473` on `main`. This overlay adds scheduler-mediated, dependency-scoped communication to the Phase 03 serial execution preview. Node 22.13+; existing external isolation and development-only requirements still apply.

## Modules

1. Structured communication: version-1 `handoff` envelopes with a unique message ID, work ID, sender/recipient task IDs, source attempt and SHA-256 payload digest. The body references an existing validated, sanitized `execution_results` row; no duplicate raw transcript or claim token is stored.
2. Task handoff: after a task passes, the scheduler publishes a message to every direct dependent task in the reviewed DAG. Result, publication, state and audit events commit together. Failed or blocked tasks do not publish downstream results. Each recipient attempt has a distinct receipt; retries preserve the message ID. Receipt states are prepared/offered and valid response recorded, not independently attested delivery, reading or comprehension. Malformed output, unsafe filesystem changes, interrupted execution and operator recovery do not create a valid response receipt.
3. Scoped context: the runner verifies the source task's current passed attempt, payload digest, role and schema; only direct declared dependency results are included in the next prompt. The existing `dependencyResults` field is retained; `handoffMessages` contains corresponding envelopes in the same order. Messages cannot expand the task's approved paths, permissions or role. Large dependency context or adapter arguments above 96 KiB block rather than silently truncate. This conservative byte budget is not a provider token limit; provider limits may be lower. Text is untrusted and best-effort redacted, not safe to include secrets. No arbitrary chat, inter-project transport or parallel messaging is introduced.
4. Communication history: SQLite tables `agent_messages` and `agent_receipts` hold metadata and per-attempt receipts. Existing work reports contain message events; `work/handoffs/INDEX.md` lists published, offered and response-recorded history. No new work folders or manual edits to generated files are needed.

## Usage

After applying the seven source files on the reviewed framework checkout, link the updated framework and run the existing Phase 03 execution flow in an isolated development project:

```sh
ai-agents execution plan request.json > plan.json
# Review and approve exact writer paths in the plan before registration.
ai-agents execution create plan.json
ai-agents execution run WORK-ID --confirm-isolated
ai-agents execution messages WORK-ID
ai-agents work report WORK-ID
ai-agents work sync
```

Replace `WORK-ID` with the returned ID. `messages` returns metadata, digests and receipt timestamps; the existing execution results and handoffs report retain the reported summary and evidence. A receipt means the scheduler prepared context for an attempt; a response timestamp means it persisted a schema-valid result and accepted observed file changes, not that a model actually read each handoff. This metadata does not imply verification of agent identity or evidence authenticity. The CLI returns only the specified work's history.

Existing Phase 03 in-progress execution plans are supported: passed results are lazily backfilled when a dependent task next runs. Historical delivery receipts are not invented; already-completed old work is not retroactively populated. Manual workflow-only jobs remain unchanged. Message integrity hashes detect accidental changes to referenced results, not malicious modification of both the database and hashes. The database is trusted local state, not a sandbox or cryptographic audit authority. Back up project state before upgrading; do not downgrade while new features are in use.

All source inputs, database and generated reports remain local by default. Keep `work/` and `.ai-agents/` out of public commits and do not enter credentials, secrets, personal data or private reasoning into prompts or evidence. External sandboxing, native client permission verification, peer-to-peer/asynchronous communication, parallel writers, autonomous memory retrieval and automatic bug repair are not implemented in this phase.

## Verification

Run `node --test tests/communication.test.mjs tests/execution.test.mjs tests/work-tracker.test.mjs tests/workflow-engine.test.mjs` on Node 22.16.0 or compatible. The overlay includes 12 communication tests plus 41 previously implemented regression tests, for 53 total. They cover envelope routing, payload binding, retries, recovery, project isolation, legacy backfill, altered payloads, bounded context, redaction examples, CLI/Markdown history and transaction rollback. Existing subprocess fixtures exercise runner mechanics, not real model providers. Full repository clone remains blocked by DNS in this environment, so installer/lifecycle/rulebook suite and real Claude/Cursor/OpenCode clients were not tested here. No remote changes are made by this overlay.
