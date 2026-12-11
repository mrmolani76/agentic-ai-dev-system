# Phase 03 — Agent Execution Engine (runtime preview)

Baseline: main `f11c519daa744de3202f533908499ced57f50b2b`. Node 22.13+ on POSIX. Phase 03 adds a scheduler-driven serial runner above the existing SQLite Workflow Engine and Work Tracker. No new service, Git operation, production access, deployment or email integration is introduced.

## Operator workflow

Install or update the framework in a **disposable, externally isolated, development-only** checkout with no secrets, production access, untrusted hooks, MCP servers or remote Git credentials. Review native client permissions and provider data-sharing before using a real client. Restrict filesystem/process/network access externally; the runner is not a sandbox. Do not run on a shared checkout or with other processes modifying it. This preview refuses symlinks, hard-linked files, potential credential files (including `.env.example`), special files, or snapshots larger than 25,000 entries / 256 MiB. Large projects and dependency trees with symlinks need a later isolation implementation.

After installing the approved package and linking it, use:

```sh
ai-agents start "Build a backend API and frontend form" > proposed.json
# Review the proposed DAG, refine objectives, and add exact approved relative file paths to each writer.
ai-agents execution create proposed.json
ai-agents execution run WORK-ID --confirm-isolated
ai-agents work status WORK-ID
ai-agents work report WORK-ID
```

`start` now proposes a plan rather than launching an untracked native supervisor. This is an intentional compatibility change; it prevents the old launcher from bypassing tracking. To make a scoped plan directly, use `ai-agents execution plan request.json > proposed.json`. Example request:

```json
{"instruction":"Build a backend API and frontend form","roles":["backend","frontend"],"scopes":{"backend":["src/api.js"],"frontend":["src/form.js"]}}
```

Omit `roles` for deterministic keyword routing. No matching keywords produces an analysis/architecture/verification-only proposal, not a guessed writer. `roles` is an explicit override; the planner is heuristic rather than an LLM-driven planner. A writer must have explicit exact paths; protected configuration, state, secrets and Git paths are prohibited. The normal flow is analyst, architect, optional design, serial specialists, optional performance, and independent tester/reviewer/security gates. Review objectives and dependency order before `create`. Existing work created by the manual workflow interface stays manual; execution plans use their own claim interface. The execution interface checks installed manifest hashes, installed rulebook and development policy when invoked via the main launcher.

## Adapters and runtime behavior

- OpenCode: primary `aid-supervisor` receives a single-task delegation request for the selected specialist. Directly selecting an installed subagent as a top-level CLI session can fall back to a primary agent; the adapter deliberately uses the existing supervisor. Delegation and identity are reported by the client, not independently attested.
- Claude Code: `claude -p --agent aid-ROLE --output-format text --permission-mode default`.
- Cursor: `agent --print --output-format text`, with `--mode ask` for read-only roles; the installed role file is explicitly requested in the prompt, not selected by an independently verified native subagent switch. Native permissions may deny edits or checks; no permission bypass switches are passed.
- Fixed executable names resolved from absolute PATH entries; no shell interpolation. Process output is capped at 1 MiB and timeout at 120 seconds by the CLI (library range 10 ms to 15 min). Timeouts and uncertain termination retain the running claim and require operator recovery. A POSIX process group is killed on timeout, but detached descendants may escape; verify all processes stopped externally. The raw transcript, stderr and claim token are not stored as agent output.
- The runner serializes its claims against manual workflow claims. A passed task requires the expected work/task/role, structured fields, evidence and no blockers. Dependency results from persisted prior attempts are included in the next prompt. Actual before/after file hashes are checked against exact approved scope and the reported changed file list. This is post-execution detection, not prevention. Violations block work; changes remain for operator review, no automatic rollback. The checker cannot detect transient changes reverted before the final snapshot or activity outside the checkout. No independent attestation of model identity, tool use or command output is provided. Never equate scheduler status with independently verified application correctness.
- Execution result, state transition, audit events and tracker notes are saved in one SQLite transaction. `work/agent-runs/tracker/`, `handoffs`, `changes`, `bugs`, and `testing` indexes refresh after execution. Read-only reported failures can retry within project `maxRetries`; failed writers stop instead of automatically re-running on potentially modified code. Automatic repair belongs to Phase 07. A fresh process can resume after a completed step using the same Work ID.
- `ai-agents execution recover WORK-ID TASK-ID --confirmed-stopped` requires the operator to confirm every worker stopped and inspect the checkout. It marks interrupted work blocked (not success) rather than blindly retrying. Create a fresh reviewed plan after resolving the problem. If projection refresh fails after a result is committed, inspect SQLite state and use `ai-agents work sync`, not duplicate registration. If authoritative state changed during a run, stop and verify it before recovery.

## Privacy and limits

Do not enter secrets or personal data into requests, evidence or results. Raw inputs are persisted by the existing engine, and task prompts are command-line arguments visible to local processes. Result text has a limited best-effort redaction filter. Runtime relies on host/client isolation; provider authentication and native client permission enforcement are not implemented by this layer. No claim that separate agents actually ran until a real client is tested. No automatic shipping; `--confirm-isolated` is an operator assertion, not a substitute for an actual sandbox.

## Verification

Run `node --test tests/execution.test.mjs tests/work-tracker.test.mjs tests/workflow-engine.test.mjs`. Tests exercise plan/role routing, scope validation, command construction, real Node subprocess fixtures, complete SQLite-backed DAG execution, tracker projections, output validation, retries and recovery. No real AI provider invocation was performed: OpenCode, Claude Code and Cursor CLI were not installed in this environment. Full installer/native-client and regression suite remains pending because the repository clone failed with DNS resolution error. The prior Phase 02 files used as baseline were matched against published Git blob hashes where checked. The actual fixture execution is not proof of native client compatibility.

Client references: https://opencode.ai/docs/cli/commands/ ; https://opencode.ai/docs/agents/ ; https://github.com/anomalyco/opencode/issues/36764 ; https://code.claude.com/docs/en/cli-reference ; https://cursor.com/docs/cli/reference/parameters .
