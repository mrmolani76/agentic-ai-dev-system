# Agentic AI Development System — Pending Phases Master Roadmap

**Document status:** Proposed implementation specification; not an implementation or test certificate  
**Date:** 2026-12-11  
**Repository:** `mrmolani76/agentic-ai-dev-system`  
**Verified branch:** `main`  
**Baseline commit:** `b81e0a5d9076f8603f7d03d0f04cf0040b7009d2`  
**Scope:** Development-only reusable framework for Claude Code, Cursor and OpenCode.  
**Delivery policy:** Main branch only; fresh explicit user approval before each commit/push. No production deployment, Cloudflare integration, or automatic remote shipping.

## 1. Executive status

Phases 01–04 were published earlier. Phases 05–14 local preview modules and CLI wiring were added in the v0.4.0 implementation pass (no automated test run in that pass; live client/delivery/email remain disabled or not run). This is a count of roadmap items, not production readiness.

| Phase | Module | Deliverables | Status | Published commit / dependency |
|---|---|---:|---|---|
| 01 | Central Rulebook | 4 | Published preview | `10fa422` |
| 02 | Work Tracking | 6 | Published preview | `f11c519` |
| 03 | Agent Execution | 6 | Published preview | `3afdb41` |
| 04 | Agent Communication | 4 | Published preview | `b81e0a5` |
| 05 | Advanced Parallel Execution | 5 | Local preview | serial default; isolation opt-in |
| 06 | Smart Memory Engine | 5 | Local preview | `core/memory` |
| 07 | Self-Healing Engine | 5 | Local preview | `core/repair` |
| 08 | Verification Engine | 5 | Local preview | dry-run default |
| 09 | Approval Engine | 5 | Local preview | `core/approvals` |
| 10 | GitHub Automation | 6 | Local preview | execute disabled unless shipping flag |
| 11 | Email Notification Engine | 4 | Local preview | mock/dry-run |
| 12 | AI Model Routing | 4 | Local preview | `core/models` |
| 13 | Technology Profiles | 6 | Local preview | six profile specs |
| 14 | Complete Integration Testing | 6 | Scaffold only | matrix **not run** |
| **Total** | | **71** | **01–13 preview / 14 scaffold** | live attestation pending |

### Existing foundation and constraints

- Fourteen role contracts: supervisor, analyst, architect, backend, frontend, database, ui-ux, tester, debugger, reviewer, security, performance, devops and documentation; 28 namespaced skills; three installation variants. Role count does not mean all agents run on every task.
- SQLite at `.ai-agents/workflow.sqlite` stores authoritative work, tasks, events, tracker notes, execution plans/results and mailbox records. Markdown under `work/` is a projection. Existing manual workflow and execution interfaces are distinct.
- Current `ExecutionRunner` serializes runtime claims and requires exact approved writer paths, `maxConcurrentWriters: 1`, development mode and external isolation confirmation. Before/after hashing detects changes; it does not prevent access or transient changes. The current snapshot refuses symlinks, hard links, potential credential files and oversized trees.
- Current plan generation is keyword-based. `ai-agents start` proposes a plan; it does not automatically run agents. Live Claude, Cursor and OpenCode identity, permissions, provider behavior and model selection are not yet attested.
- Existing `agent_messages` and `agent_receipts` provide dependency-only handoffs, SHA-256 payload references and per-attempt offers/valid-response timestamps. They do not prove reading, model identity or delivery. Current prompt limit is 96 KiB; no arbitrary chat or cross-project context.
- Workflow uses `node:sqlite` and needs Node 22.13+ (POSIX runtime preview). `package.json` still declares Node >=20. Reconcile this before advertising a universal install; either raise the minimum or explicitly gate SQLite commands with clear errors. Keep older installer support only if tested.
- Rulebook mandates three independent final gates (tester, reviewer, security), a maximum of three retries after initial attempt, no blind writer retry, sanitized audit records, and explicitly authorized shipping outside agent execution.

## 2. Target architecture and execution contract

```mermaid
flowchart TD
    U[User request] --> P[Supervisor and reviewed task DAG]
    P --> A[Policy and approval preflight]
    A --> W[SQLite workflow state]
    W --> S[Scheduler and leases]
    S --> X[Isolated worker workspaces]
    M[Project memory and model routing] --> X
    T[Technology profiles] --> X
    C[Dependency mailbox] <--> X
    X --> R[Validated result and scoped changes]
    R --> J[Serialized integration and conflict checks]
    J --> V[Independent verification]
    V -->|Failure, within policy| H[Bounded repair and retest]
    H --> S
    V -->|Pass| F[Evidence and final work report]
    F --> G[Fresh operator approval]
    G -->|Approved only| D[GitHub delivery]
    D --> N[Authorized notifications]
    W --> L[Markdown projections and audit]
```

The diagram is the desired end state, not current behavior. Safety checks are incremental from Phase 05 onward; Phase 09 adds persistent approvals and Phase 10 adds remote delivery. No phase may rely on a future safety module for an unsafe action today.

### Common design rules

1. Keep the framework reusable and independent of a specific application. Project-specific configuration, memory, secrets and work records stay in the target project or its local state directory.
2. SQLite remains authoritative. Add schema migrations with version checks and backups; never destroy old records or synthesize evidence. Markdown is deterministic and rebuildable. Retain existing manual work and legacy execution plans; test upgrade compatibility.
3. Use explicit validated schemas for plans, results, messages, memory, verification, approvals and delivery. Treat all agent text, repository content and command output as untrusted data. No shell interpolation of agent input; use fixed executables and validated argument arrays.
4. Separate scheduler, worker, integration, verification and delivery authority. Workers cannot modify rules, approvals, SQLite state, Git metadata or protected files. Enforce via actual external isolation and restricted process credentials, not just prompts or snapshots. Fail closed when capability is unavailable.
5. Never record secrets or private reasoning. Audit concise decision summaries, actual command outcomes, result digests and scope. Keep sensitive local artifacts out of public commits; redaction is defense in depth, not a guarantee.
6. Use scoped IDs: Work ID, task ID, attempt, message ID, worker/workspace ID, evidence ID, repair ID, approval ID and delivery ID. Persist timestamps and state transitions; exclude claim tokens from reports. Bind evidence and approvals to immutable snapshot/diff digests.
7. Preserve user files and uncommitted changes. No automatic reset, force push, destructive cleanup or branch deletion. No remote actions without fresh scope-specific approval. No production, deployment or infrastructure calls.
8. Do not claim work is verified merely because an agent supplied a passing JSON result. Separate scheduler completion, independently observed check status, approval and shipped status.
9. Maintain a serial fallback. Unsupported platform/client, unclear scope, missing runtime sandbox or invalid config must block or fall back explicitly where safe. Never silently relax permissions.
10. Every phase includes tests, docs, migration/recovery notes, and a completion report; do not advance the published baseline until the operator approves the exact changes.

### Proposed state model

| Entity | Proposed lifecycle |
|---|---|
| Work | pending → in progress → verification pending → verified / blocked; delivery tracked separately |
| Task | pending → claimed → executing → result ready → integrating → passed / failed / blocked / recovery required |
| Workspace | reserved → prepared → running → sealed → integrated / quarantined → eligible for cleanup |
| Check | queued → running → passed / failed / skipped / unavailable / interrupted |
| Repair | proposed → authorized within scope → running → retest → resolved / exhausted / blocked |
| Approval | pending → approved / denied / expired / revoked → consumed (one-time) |
| Delivery | proposed → approved → executing → remote verified / failed / uncertain |
| Notification | queued → sending → sent / retry scheduled / dead letter / suppressed |

These are logical states. Map them to existing engine statuses via explicit migrations or separate tables, not undocumented replacements. A blocked/uncertain state must not be silently converted into success.

### Proposed implementation map

```text
core/
  workflow/          # existing scheduler and state
  tracking/          # existing Markdown projection
  execution/         # existing plan, client adapters and runner
  communication/     # existing dependency mailbox
  parallel/          # Phase 05
  memory/            # Phase 06
  repair/            # Phase 07
  verification/      # Phase 08
  approvals/         # Phase 09
  delivery/          # Phase 10
  notifications/     # Phase 11
  models/            # Phase 12
  profiles/          # Phase 13
  migrations/        # proposed shared schema migration support
profiles/            # versioned technology profiles
fixtures/            # Phase 14 disposable test projects
 tests/              # module + regression + integration suites
 docs/               # phase specs and operation guides
```

All new filenames, commands, config keys and schemas below are proposals, to be reviewed against the implementation baseline before coding. They are not currently available commands.

## 3. Phase 05 — Advanced Parallel Execution (5 deliverables)

**Objective:** Run independent agents concurrently without corrupting shared files, state or verification evidence. Preserve the existing serial runner and main-only remote policy.

**Dependencies:** Phase 03 runner/snapshot/claim API, Phase 04 mailbox, Phase 01 policy. External runtime isolation is a hard prerequisite for multiple writers, not a substitute provided by Git worktrees.

| ID | Deliverable | Implementation requirements | Acceptance criteria |
|---|---|---|---|
| 05.01 | Isolated workspaces | Create per-attempt local detached worktrees or controlled copies from a pinned base. Record base digest, workspace ID and owner; verify no secrets, unsafe symlinks, shared writable state or untrusted hooks. Keep controller DB outside worker mount. | Two workspaces cannot modify each other's files or controller state under the tested isolation backend; unsupported isolation refuses parallel writers. |
| 05.02 | File locking | Transactional path reservations keyed by work/task/attempt; normalize paths and detect exact/ancestor/case aliases. Read/write rules, resource locks and safe recovery after worker termination. | Concurrent overlapping writes cannot both be granted; failed acquisition leaves no leaked reservation; stale lease never releases an active writer. |
| 05.03 | Concurrent scheduler | Compute ready DAG tasks, bound global and per-work concurrency, enforce independent dependencies and non-overlapping scopes, dispatch workers with separate snapshots, retain manual/serial exclusion. | Independent fixture workers overlap in wall time; dependency order preserved; cap never exceeded; manual claims cannot interfere. |
| 05.04 | Integration/conflicts | Workers produce scoped patches and observed hashes. Controller serially checks expected base/current state, path permissions, result identity and conflict conditions; stage in scratch integration tree; publish pass/handoffs only after successful integration. | Disjoint changes integrate deterministically; stale base, overlapping or unexpected changes block without overwriting user files; gates see final integrated revision. |
| 05.05 | Cleanup/recovery | Persist workspace/lease lifecycle, process identity and integration journal. Quarantine uncertain attempts; recover after confirmed termination; clean only framework-owned, safely disposable workspaces. | Crash between launch/result/integration/cleanup is recoverable; no user data removed; no auto retry or cleanup while a worker may still run. |

### Design details

- Proposed modules: `core/parallel/{scheduler,workspace,locks,integrator,recovery}.mjs`, integration with `core/execution/runner.mjs`, `core/workflow/engine.mjs`, `core/communication/mailbox.mjs`, `src/rulebook.mjs` and installer configuration. Test files `tests/parallel-*.test.mjs`.
- Add `parallel_batches`, `worker_attempts`, `path_locks`, `integration_journal` tables with composite foreign keys to work/task/attempt. Store only opaque worker metadata; claim secrets are never rendered. Transactions allocate claims and reservations together; use an integration intent + reconciliation journal because filesystem writes and SQLite cannot be a single atomic transaction.
- Keep `maxConcurrentWriters=1` as default. Proposed opt-in limits: `maxConcurrentAgents=2`, `maxConcurrentWriters=2` only after supported isolation preflight and explicit configuration review. Hard bounds and conservative scheduling when dependencies share resources. No native permission bypass. Phase 05 must update the current rulebook and config validator together before allowing writers >1.
- Git worktree is not a security sandbox; `.git` metadata can be shared and current snapshot rejects worktree pointers or other unsupported layouts. Audit user-visible source separately from controller-owned metadata. Use independently enforced mount/process/network restrictions, separate temporary home, reviewed environment and no credentials in workers. Do not create/push remote feature branches; no worker commits. If a baseline cannot be represented without an unauthorized commit, use a controlled copy or block.
- Require clean/approved immutable input; never stash/reset user changes automatically. Verify base fingerprints and exact paths before applying any patch. Treat deletes, mode changes, directory operations and case-only renames explicitly. Do not use automatic conflict resolution that silently discards edits.
- Read-only tasks can run on pinned integrated snapshots; final tester, reviewer and security gates must observe the same revision after all writers integrate. Invalidate checks on revision change. Serialize tracker projections in controller; parallel workers must not hash or mutate the live SQLite DB or `work/`.
- Preserve mailbox semantics: result-ready is not passed, dependency publication happens only after integrated success. Failed tasks cannot publish successful handoffs. Record worker start/exit, conflict, integration digest, release and quarantine events.

### Proposed operator interface

```sh
ai-agents execution run WORK-ID --confirm-isolated --parallel 2
ai-agents execution workers WORK-ID
ai-agents execution recover WORK-ID TASK-ID --confirmed-stopped
ai-agents execution cleanup WORK-ID --dry-run
```

Cleanup that removes retained data requires reviewed scope and explicit authorization. `--confirm-isolated` alone never enables unsafe concurrency.

### Test and completion gate

- Unit: canonical path locks, dependency readiness, capacity, state transitions, patch validation, stale base, permission rejection.
- Integration: simultaneous subprocess fixtures with barrier synchronization; disjoint/overlapping changes; read-only workers; writer and manual exclusion; same final snapshot gates; real local Git workspace operations in disposable fixtures.
- Failure: worker timeout/detached descendants, failed process, disk full, partial apply, SQLite busy, interrupted journal, unexpected symlink/hardlink, cleanup traversal, duplicate recovery, worker access to protected files.
- Evidence: measured concurrency, before/after hashes, scope and conflict reports, external isolation capability test. If external isolation cannot be verified, mark multi-writer runtime unavailable and Phase 05 partial, even if scheduler fixtures pass.

## 4. Phase 06 — Smart Memory Engine (5 deliverables)

**Objective:** Project-scoped, evidence-linked reusable knowledge that helps agents avoid repeating mistakes without expanding authority or leaking information.

| ID | Deliverable | Implementation requirements | Acceptance criteria |
|---|---|---|---|
| 06.01 | Project knowledge | Typed records for architecture, conventions, components, interfaces and approved facts; source path/revision and validity status. | Retrieval never crosses project boundary; facts cite originating records and stale facts are flagged. |
| 06.02 | Decision memory | Record decision, alternatives, rationale summary, owner, source Work ID, supersedes links and review status. | Superseded decisions remain historical but are not presented as active instructions. |
| 06.03 | Bug/solution memory | Store symptom, root cause, affected scope, repair and actual verification reference. | Failed/unverified fixes are not recommended as verified solutions; matching prior bug is retrievable. |
| 06.04 | Context retrieval | Deterministic local text/tag search, task/role relevance, revision validation, top-K and byte/token budget. Inject labeled data into prompts. | Relevant records appear with provenance; stale/oversized or irrelevant content is excluded or clearly marked; prompts stay within existing bound. |
| 06.05 | Memory management | Review, approve, supersede, archive, export, retention and authorized deletion; regenerate Markdown, log lifecycle. | Changes audited, repeated imports idempotent, protected data excluded, approved deletion removes associated search index content. |

### Design details

- Proposed `core/memory/{store,retrieve,policy,projection}.mjs`; SQLite `memory_entries`, `memory_revisions`, `memory_links` with work/task/evidence references. Keep `tracker_notes` compatible; import existing curated memory as candidate records with provenance, not automatically trusted facts.
- Record types: `architecture`, `convention`, `decision`, `bug`, `solution`, `constraint`, `lesson`. Fields: `id`, `projectScope`, `kind`, `title`, `body`, `tags`, `sourceWork`, `sourceTask`, `sourceEvidence`, `sourceRevision`, `status`, `createdAt`, `reviewedAt`, `supersedes`.
- Status: candidate, approved, stale, superseded, archived. Only reviewed or suitably verified active records eligible for automatic context; human review for policy/conventions. Never treat memory as a permission grant. Conflicting records surfaced, not silently resolved.
- Start with local SQLite search (FTS5 if capability checked, otherwise deterministic text search); no vector service, third-party embedding provider or cross-project sharing by default. Optional embeddings require separate approval and data policy, not a prerequisite.
- Rank by tag match, text relevance, role, current revision and freshness. Reserve prompt budget for mandatory instructions and mailbox first; if budget insufficient omit lower-priority memory with a recorded reason. Bound record sizes and sanitize display.
- `work/MEMORY.md` and `work/memory/INDEX.md` remain projections; link to canonical source. Do not overwrite locally edited files. Avoid storing raw transcripts, credentials, customer data or private reasoning; specify retention, backups and purge limitations.

### Proposed commands and tests

```sh
ai-agents memory add ENTRY.json
ai-agents memory search "database migration"
ai-agents memory review MEMORY-ID
ai-agents memory archive MEMORY-ID
ai-agents memory sync
```

Review/approval and deletion are operator-controlled. Test project isolation, stale revision, supersession, duplicate import, injection-resistant scope handling, oversized context, deterministic ranking, database reopening, index cleanup and safe Markdown projection. Validate existing runtime prompt compatibility and Phase 04 message budget. Completion requires a fixture proving a later task retrieves a verified prior solution with evidence and cannot inherit permissions from it.

## 5. Phase 07 — Self-Healing Engine (5 deliverables)

**Objective:** Diagnose and repair eligible failures automatically inside the already approved scope, then rerun relevant gates. Never hide a failure or blindly repeat a writer.

| ID | Deliverable | Implementation requirements | Acceptance criteria |
|---|---|---|---|
| 07.01 | Root cause analysis | Classify observed test failures, scope violations, infrastructure errors, invalid output, timeouts and dependency blockers; assign debugger to eligible failures. | Structured diagnosis references concrete evidence; uncertain/unsafe failures are not auto-repaired. |
| 07.02 | Automatic fix | Generate reviewed-scope repair tasks with exact paths, pinned base and acceptance criteria; run debugger in isolated workspace. | Repair cannot widen scope or change tests merely to pass; unsafe patch blocks; original history preserved. |
| 07.03 | Retesting | Determine impacted checks and descendants, invalidate stale results, rerun affected tests and independent final gates after integration. | Failure → fix → observed pass sequence retained; old pass evidence cannot satisfy a changed revision. |
| 07.04 | Retry management | Persist repair attempt count and fingerprint; max three retries after initial attempt across repair chain, not reset by restart or new task IDs. | Repeated failure stops at cap; restart preserves counters; no blind writer retry. |
| 07.05 | Escalation | Create blocked report with root cause, failed evidence, attempt history, residual changes and required operator decision. | Permission denial, missing tools, scope expansion, uncertain process, exhausted budget and integration conflict escalate rather than loop. |

### Design details

- Proposed `core/repair/{classifier,planner,controller,history}.mjs`; `repair_cycles`, `repair_attempts`, `check_invalidations` tables. Link original task, failing check, repair task, evidence IDs, source and target snapshot digests. Do not mutate old results into new ones.
- Define machine-readable failure categories: `test-failure`, `review-finding`, `security-finding`, `scope-violation`, `missing-capability`, `permission-denied`, `timeout-uncertain`, `state-integrity`, `merge-conflict`, `budget-exhausted`. Only explicitly eligible local functional issues enter automatic repair. Security issues require reviewed scope and safe re-verification; permission and isolation issues require operator intervention.
- Phase 07 precedes Phase 08; implement a minimal **observed** check runner contract first (fixed allowlisted test command, exit status, timestamp and revision digest), then expand it in Phase 08. If verification cannot actually run, repair cannot declare success. A model's evidence string is not a test result.
- Create repair subgraph linked to original Work ID or an explicit child Work ID with shared retry budget; existing DAG cannot be silently altered after registration. Preserve mailbox messages/receipts for historical attempts and invalidate only future consumption of stale evidence.
- Rollback is explicit and constrained to framework-owned staged changes; never reset an operator's project. Keep failed workspace quarantined and retain diagnostic output within privacy/budget policy.

### Proposed commands and tests

```sh
ai-agents repair status WORK-ID
ai-agents repair propose WORK-ID
ai-agents repair run WORK-ID --confirm-isolated
```

Test failing fixture corrected within scope, repeated deterministic failure, exhausted attempts, restart persistence, denied permission, uncertain timeout, out-of-scope patch, no regression suppression, stale evidence invalidation, unsuccessful repair rollback/quarantine and independent re-verification. Completion requires one real fixture test failure repaired and independently rerun, plus proof that unsafe or unrepairable cases stop.

## 6. Phase 08 — Verification Engine (5 deliverables)

**Objective:** Produce reproducible, independently observed evidence for the exact integrated revision. Keep agent review separate from actual test execution.

| ID | Deliverable | Implementation requirements | Acceptance criteria |
|---|---|---|---|
| 08.01 | Unit checks | Operator-reviewed command registry, executable/argv validation, timeout, output cap, exit code and test count parsing where supported. | Real passing and failing commands produce different statuses; missing command is unavailable, not pass. |
| 08.02 | Integration checks | Disposable local services/test DB, explicit test env, fixtures, cleanup and isolation; no production endpoints. | Local multi-component fixture exercises actual interaction; teardown confirmed; missing service blocks required check. |
| 08.03 | End-to-end checks | Approved browser/API/app fixture flows, acceptance-criteria traceability and evidence artifacts. | Required user flow assertions run against the pinned revision; screenshots/logs are local, bounded and sanitized. |
| 08.04 | Security checks | Scope/secret checks, dependency and static analysis using approved local tools; authorization/data isolation tests; explicit severity policy. | Seeded violation blocks release; unsupported scanner never implies clean; required findings resolved or formally blocked. |
| 08.05 | Independent review | Reviewer, tester and security agent results plus deterministic evidence aggregation, revision binding and final gate rules. | No writer self-approves, no stale evidence passes, every required gate present and satisfied before verified state. |

### Design details

- Proposed `core/verification/{registry,runner,evidence,gates,report}.mjs`; `check_definitions`, `check_runs`, `evidence_artifacts`, `verification_snapshots` tables. Registry is reviewed configuration, not arbitrary shell commands emitted by agents. Each check declares `id`, `kind`, `argv`, `cwd`, `required`, `timeoutMs`, `environmentProfile`, `expectedArtifacts`, `acceptanceCriteria`.
- Result schema includes `checkId`, `workId`, `snapshotDigest`, `attempt`, start/end timestamps, exit code/signal, outcome, artifact digests, observed summary, tool version, truncation flag and failure reason. Store raw artifacts only if authorized; strip secrets before projection.
- Require mandatory checks for every supported profile; distinguish passed, failed, skipped, unavailable and interrupted. Required skipped/unavailable checks block. Independent agent review can supplement but not substitute for command results. Review exceptions must be explicit and cannot override non-waivable safety gates.
- Run checks in separate restricted environment with no production credentials, network disabled by default except explicitly authorized local/test needs. Use isolated test database and ports. Check command scripts are executable untrusted code; enforce host isolation rather than assume package scripts are safe.
- Phase 05 integration and Phase 07 repair invalidate evidence when snapshot changes. Final evidence bundle includes requirement-to-test mapping, changed-file digest, check results, limitations and review findings. Write `work/testing/INDEX.md` and existing report projections; future CI reports are distinct from local checks.

### Proposed commands and tests

```sh
ai-agents verify plan WORK-ID
ai-agents verify run WORK-ID --confirm-isolated
ai-agents verify report WORK-ID
```

Test real subprocess pass/fail, timeout and missing executable, malicious argv/shell metacharacters, output truncation, stale snapshot, absent independent gate, required skipped test, changed test files, local fixture database cleanup, policy exceptions and evidence persistence. Completion requires independent actual checks on a known failing and a known passing revision; neither model claims nor synthetic records alone count.

## 7. Phase 09 — Approval Engine (5 deliverables)

**Objective:** Bind operator authorization to a precise operation, exact target and reviewed content. No agent may grant itself permission.

| ID | Deliverable | Implementation requirements | Acceptance criteria |
|---|---|---|---|
| 09.01 | Operation-specific permissions | Define approval types for scoped sensitive operations, local commit, remote push and optional future delivery actions; validate authenticated operator context. | Approval for one operation/repository/digest cannot authorize another; agents cannot mint approvals. |
| 09.02 | Change review | Present exact paths, diff digest, base/head, verification evidence, destination and intended effects. | Operator can inspect what will change; content change invalidates prior approval. |
| 09.03 | Expiry/replay prevention | One-time approval IDs, expiry, nonce, operation lease and atomic consumption; uncertain outcomes require reconciliation. | Expired/replayed/revoked/wrong-head approvals rejected; concurrent consumers cannot both proceed. |
| 09.04 | Denial handling | Persist denial/revocation and stop operation; prevent automatic prompt loops or fallback bypass. | Denied request does not execute; renewed request requires genuinely new operator decision. |
| 09.05 | Audit history | Record requester, approver identity reference, action, scope digest, decision, time and outcome without credentials. | Complete evidence-to-approval-to-delivery trace; projection cannot be used to grant authority. |

### Design details

- Proposed `core/approvals/{policy,requests,review,consume}.mjs`; `approval_requests`, `approval_decisions`, `approval_consumptions` tables. Bind to repository identity, branch, expected head, snapshot/diff digest, verification bundle hash, operation and expiry. Use trusted operator interface outside worker process/SQLite write scope; a local CLI alone is not authenticated unless the host enforces identity and access separation.
- Default deny. User's standing main-only policy permits only explicitly approved individual commit/push; branch creation, PR/merge/deletion and production actions disabled. A single reviewed request may cover commit and push only if both are explicitly listed and tied to unchanged content and target; each action separately recorded. No blanket approval for future phases.
- Approval records in Phase 02 `tracker_notes` are informational only; never migrate them into valid grants. Require fresh approvals via trusted interface. Worker results or Markdown edits cannot issue grants.
- On execution reserve/consume approval before external operation, persist intent, then reconcile actual outcome. If network timeout or unknown outcome, do not replay; inspect remote state. If content/head/evidence changes, require fresh review.

### Proposed commands and tests

```sh
ai-agents approval request WORK-ID --operation push
ai-agents approval inspect APPROVAL-ID
ai-agents approval decide APPROVAL-ID --deny
ai-agents approval status WORK-ID
```

An approve action must be exposed only via the trusted operator path. Test unauthorized caller, wrong branch/digest/head, stale evidence, expiry, replay, concurrent consumption, denied and revoked grants, legacy note forgery, and partial delivery reconciliation. Completion requires adversarial fixture proving agent cannot self-authorize even if it returns approval-like JSON.

## 8. Phase 10 — GitHub Automation (6 deliverables)

**Objective:** Controlled delivery after independent verification and fresh authorization, with remote verification and no accidental publication of local state.

| ID | Deliverable | Implementation requirements | Acceptance criteria |
|---|---|---|---|
| 10.01 | Git preflight | Verify repository, remote, branch, base/head, diff scope, clean/approved user changes, ignore policy, evidence digest and remote capability. | Wrong repo, stale head, protected paths, secrets/state or unapproved changes refuse operation. |
| 10.02 | Commit preparation | Stage only reviewed files, verify blob/tree digest, create explicitly approved commit without force or unrelated changes. | Commit has intended parent/tree and exact changed files; unapproved files remain untouched. |
| 10.03 | Push | Non-force fast-forward main update using expected head; use authenticated connector/API or Git with scoped permissions. | Remote main verified at expected commit; stale head or ambiguous response blocks/reconciles, never force pushes. |
| 10.04 | Optional PR workflow | Design/test provider capability and review interface behind explicit policy flag. Main-only policy leaves real PR/feature branches disabled. | Default rejects PR/branch creation; mock or separately authorized disposable-repo tests cover capability. |
| 10.05 | CI verification | Read checks for exact commit, classify required/pending/failed/missing, bounded polling and explicit timeout; store CI reports. | No stale/unrelated check can mark delivered verified; failed/missing required CI remains incomplete. |
| 10.06 | Optional merge/cleanup | Policy-gated merge/delete capability, expected head checks, required CI and operation-specific approval. Disabled on main-only target; never delete main. | Main-only default refuses merge/branch deletion; mock tests cover denied/authorized paths without affecting real branches. |

### Design details

- Proposed `core/delivery/{git,github,preflight,controller,ci}.mjs`; `delivery_intents`, `delivery_attempts`, `remote_checks` tables. Separate transport from policy. No credentials in project configuration, agent environment, command arguments, reports or public artifacts; use host credential store/connector with least privilege.
- Prefer Git fast-forward or Git data API with exact expected branch head. Fetch current head immediately before write and after success. No force pushes, automatic pull/rebase on divergence, default PR branches, merges, branch deletion or production deployment. A GitHub tree/blob upload is not a successful push until main ref verified.
- Compute digest from actual reviewed staged content, not filenames alone. Exclude `.ai-agents/`, generated work reports, credentials and unapproved artifacts. Review local Git hooks and remote configuration; do not execute untrusted hooks with privileged credentials.
- CI: use required check list from policy and provider capabilities, verify commit identity and timestamps, store `work/ci-reports/INDEX.md`. If CI triggers production deployment, stop; do not deliver to such workflow without separately resolving the development-only restriction. No blanket CI configuration changes.
- Existing repo has main-only delivery requirement. PR/auto-merge/branch deletion are **optional framework capabilities, not enabled actions for this repo**. If user never authorizes a policy change, validate their rejection paths and keep disabled. Do not claim live PR/merge verified solely through mocks.

### Proposed commands and tests

```sh
ai-agents delivery prepare WORK-ID --branch main
ai-agents delivery inspect DELIVERY-ID
ai-agents delivery execute DELIVERY-ID --approval APPROVAL-ID
ai-agents delivery status DELIVERY-ID
```

Test local disposable Git repositories, unrelated staged files, wrong remote, stale head, protected branch, expired approval, failed push, lost response after successful push, non-force behavior, exact changed-file tree, CI wrong SHA, required missing check, forbidden main deletion and disabled PR/merge. Use mock API by default; live remote smoke tests need separate explicit authorization for a disposable target. Completion requires local/fixture verification and exact live remote confirmation for any actual published commit.

## 9. Phase 11 — Email Notification Engine (4 deliverables)

**Objective:** Deliver useful, minimal work status updates only to explicitly configured recipients through an authorized transport. Email must never control the workflow or disclose source code/secrets by default.

| ID | Deliverable | Implementation requirements | Acceptance criteria |
|---|---|---|---|
| 11.01 | Work status events | Select durable triggers: work started, blocked, verification complete, delivery verified/failed and approval required. Create transactional outbox from authoritative state. | One logical event produces one outbox item per enabled recipient; no false completion notices. |
| 11.02 | Email templates | Plain text and optional escaped HTML; include Work ID, phase, status, concise approved summary, checks and action required; omit raw output. | Malicious text cannot inject headers/HTML; templates omit secrets, claim tokens and private source details. |
| 11.03 | Authorized transport | Provider-neutral interface, mock transport, opt-in configured mail provider and verified recipient allowlist; host-managed credentials. | Dry run sends nothing; unauthorized recipient or unavailable credentials blocks sending; mock transport receives correct payload. |
| 11.04 | Delivery reliability | Deduplication key, bounded retries with backoff, persistent delivery attempts and dead-letter state; handle ambiguous provider responses. | Restart resumes pending notices; duplicate event does not cause duplicate logical send; unknown outcome is reconciled, not blindly resent. |

### Design details

- Proposed `core/notifications/{outbox,templates,transport,dispatcher}.mjs`; `notification_preferences`, `notification_outbox`, `notification_attempts` tables. Outbox created in the same transaction as the authoritative event when feasible; actual transport runs after commit, separately from agents.
- Deduplication key includes project, work, event type/sequence, channel, recipient reference and template version. Do not store credentials or unredacted bodies in tracker. Validate address allowlist and header values; prevent CR/LF header injection. Prefer plain text as default.
- Notifications disabled by default. Explicit operator consent for recipient, event types and disclosure policy; never infer recipients from commit author email. Work summary should be safe for the selected recipient; links only when authorized. No sending to arbitrary addresses suggested by agent output.
- Email is best effort; a notification failure does not change actual verification or shipping status. Backoff must be bounded and configurable; ambiguous send outcomes may require human reconciliation because exactly-once email delivery cannot generally be guaranteed. Distinguish provider accepted from delivered/read.
- No background daemon implied by installation. A dispatcher command can process persisted outbox on demand; any scheduled service requires explicit configuration and support. Agent cannot approve a push through email; a notification link is not a permission grant.

### Proposed commands and tests

```sh
ai-agents notify status WORK-ID
ai-agents notify preview NOTIFICATION-ID
ai-agents notify dispatch --dry-run
```

Actual dispatch requires configured consent and a trusted operator/dispatcher context. Test event deduplication, rollback, restart, invalid recipient, CR/LF injection, HTML escaping, secret-shaped data, transport failures, bounded retry, ambiguous send and no false completion emails. Completion requires mock transport tests; any live email smoke test must be explicitly authorized and use an approved recipient.

## 10. Phase 12 — AI Model Routing (4 deliverables)

**Objective:** Select compatible, authorized models by task needs and budget while preserving role contracts and data policies across the three client variants.

| ID | Deliverable | Implementation requirements | Acceptance criteria |
|---|---|---|---|
| 12.01 | Capability registry | Versioned registry of configured models/providers, supported client, context limits, tool capabilities, privacy class and cost metadata provenance. | Unknown or unsupported model is not silently selected; registry reports unsupported capabilities. |
| 12.02 | Task-based selection | Deterministic policy using role, complexity, read/write, required tools, context size and approved data class. Support explicit overrides within policy. | Routine tasks choose eligible configured model; complex/security tasks meet required capabilities; overrides cannot bypass policy. |
| 12.03 | Fallback models | Explicit ordered fallback chain for eligible provider/capacity errors; bounded attempts; no fallback after permission denial or uncertain writer. | Unavailable provider falls back only when configured and safe; every model attempt recorded; no hidden data transfer. |
| 12.04 | Budget/usage tracking | Track reported tokens, provider cost estimates, per-work limits, timeout and fallback budgets; label unavailable usage. | Budget exhausted prevents new calls; actual vs estimated vs unknown usage distinguished; no invented pricing. |

### Design details

- Proposed `core/models/{registry,router,budget,usage}.mjs`; `model_profiles`, `routing_decisions`, `model_attempts`, `usage_records` tables. Keep model config in project-local reviewed settings; do not store API keys. Record registry revision with each route.
- Example policies: analyst and documentation may use an eligible economical model; architect, debugger and security may require stronger reasoning and suitable tools; vision-capable model only for a task that needs approved images. These are policies, not fixed vendor/model names or claims about current availability.
- Resolve capability intersection of client, adapter and provider. Use client-supported model selection only after version/capability verification. If the native client cannot expose a reliable selection mechanism, report configured/default/unknown model status rather than fabricate model identity. Pin requested model and record observed identity only when available.
- Prefer user-configured local/approved provider routes. Never transfer project code or memory to a new provider without explicit data-sharing authorization. Prevent provider fallback from replaying uncertain writer tasks. Redact provider errors and bound retry/time budgets across model and repair layers.
- Budget estimates use reviewed price schedules with currency/date/source; no hard-coded stale market prices. If usage not available, mark unknown and use conservative reservations or block strict budget mode. Byte limit from Phase 04 and actual provider context/token limits are separate; both must be respected.

### Proposed commands and tests

```sh
ai-agents models list
ai-agents models route WORK-ID TASK-ID --dry-run
ai-agents models usage WORK-ID
```

Test deterministic routing, explicit override rejection, unknown capability, unsupported client, restricted provider, context overflow, fallback success/failure, uncertain writer no replay, budget concurrency and unknown usage. Use mock clients and configurable model fixtures; actual provider routing and billing validation belong to authorized native-client smoke tests. Completion requires accurate routing and audit evidence, not a claim that all providers support every model.

## 11. Phase 13 — Technology Profiles (6 deliverables)

**Objective:** Supply version-aware, reusable stack-specific development guidance, role/skill selection, safe local test commands and acceptance criteria without forcing an application architecture.

| ID | Profile | Planned content | Acceptance criteria |
|---|---|---|---|
| 13.01 | Laravel | PHP/Composer version, routes/controllers/services, validation, policies, migrations, Eloquent, queues, PHPUnit/Pest and Pint when configured. | Detect reviewed Laravel project; propose applicable commands only; fixture verifies authorization and isolated test DB. |
| 13.02 | NestJS | Node/TypeScript version, modules/providers/controllers, DTO validation, guards, DI, ORM contracts, unit and API tests. | Detect framework/config, choose correct package manager and existing scripts, test fixture API and auth boundaries. |
| 13.03 | Next.js | App/Pages Router detection, server/client boundaries, route handlers, auth, caching, accessibility, build/lint/test as configured. | Correct router-specific guidance and safe check plan; no secret exposed to client; fixture route/render checks. |
| 13.04 | Nuxt | Version-aware Nuxt/Vue/Nitro conventions, composables, SSR/client boundaries, runtime config, API routes and component tests. | Detect configured Nuxt project; fixture validates SSR/API behavior and public/private config separation. |
| 13.05 | Python | Python version, virtual environment, pyproject/requirements, applicable framework, typing, lint/test tools, migrations where present. | Correct environment and tool detection; no global installation or arbitrary network dependency fetch; fixture tests pass. |
| 13.06 | Flutter | Dart/Flutter SDK constraints, widget architecture, state management, navigation, platform boundaries, analyze/unit/widget/integration tests. | Detect pubspec and SDK; safe test plan, widget fixture checked; absent emulator/device reported unavailable. |

### Design details

- Proposed `profiles/{laravel,nestjs,nextjs,nuxt,python,flutter}/profile.json` plus guidance Markdown and fixture manifests; `core/profiles/{detect,validate,resolve}.mjs`.
- Profile schema: `id`, `version`, detection signals, supported version ranges, recommended roles/skills, architecture constraints, test/check definitions, protected paths, acceptance templates, known limitations. Existing project rules and operator-reviewed config take precedence; profile cannot increase authority or override protected paths.
- Detect using local manifests/lockfiles and project layout, without executing arbitrary scripts. Support monorepos and multiple profiles by explicit subproject path; ambiguous detection prompts review rather than assuming. Respect existing versions and package manager; do not auto-migrate, install dependencies globally, rewrite project structure or provision infrastructure.
- Use existing scripts and configured tooling where applicable. Suggested commands are candidates requiring inspection/approval and isolated execution; e.g. `php artisan test`, `npm run test` where present, `pytest`, `flutter test`. Tool names do not guarantee availability; record skipped/unavailable explicitly. No production DB migration, deployment or secret access. Test databases must be confirmed disposable.
- Include common security, accessibility, performance and documentation checklist where relevant. Record profile version and chosen command registry in Work ID and verification evidence. Technology guidance remains separate from actual project memory and global rulebook.
- Scope initially covers the six requested profiles, not every package/framework version. Expand support based on evidence and versioned documentation when implementing; do not assert universal compatibility from one fixture.

### Proposed commands and tests

```sh
ai-agents profiles list
ai-agents profiles detect
ai-agents profiles inspect PROFILE-ID
ai-agents profiles plan WORK-ID
```

Test each profile against a representative local fixture; version mismatch, ambiguous monorepo, missing scripts/tooling, untrusted manifest text, package manager detection and profile-policy conflict. Completion requires six validated profile specs and documented fixture results; real SDK/tooling execution only counts where installed and observed. Explicitly label profile-only support versus tested runtime support.

## 12. Phase 14 — Complete Integration Testing (6 deliverables)

**Objective:** Verify the complete framework across supported clients, project types, upgrade/recovery paths and safety boundaries; produce a release-readiness report grounded in observed evidence.

| ID | Deliverable | Implementation requirements | Acceptance criteria |
|---|---|---|---|
| 14.01 | Claude Code live testing | Install variant, verify rulebook/role/skills loaded, execute a bounded disposable workflow via actual client and approved provider; verify permissions and evidence. | Observed client version, role invocation, scoped file change, handoffs and checks; unsafe operations denied or blocked by actual boundary. |
| 14.02 | Cursor live testing | Same lifecycle, confirm supported CLI flags and mode behavior; distinguish native role invocation from prompt-only role selection. | Actual supported behavior documented; no unsupported native identity claim; local fixture reaches verified or a clearly documented blocker. |
| 14.03 | OpenCode live testing | Confirm primary supervisor delegation, selected subagent identity as far as observable, native skill/rule behavior and structured results. | Actual delegation evidence, scoped work, handoffs, independent checks and recovery tested; no guessed invocation. |
| 14.04 | Installation/update testing | Fresh install all variants, managed/custom collisions, updates from prior baseline, migration, failed update recovery and local rollback procedure. | No user files lost; old work and notes retained; Node/version and compatibility requirements accurate. |
| 14.05 | Full regression and sample projects | Run all unit/module/regression suites and at least two disposable representative projects; check complete lifecycle across components. | Reproducible commands, actual totals and failures recorded, required checks pass on exact release candidate. |
| 14.06 | Failure/safety testing | Adversarial instructions, scope escape, state corruption, concurrent locks, repair cap, stale approval, unexpected remote state, notification failures, crash/restart and isolation. | Unsafe operations fail closed; unresolved critical/high blockers prevent release readiness; recovery preserves user data. |

### Test matrix and evidence

| Scenario | Claude Code | Cursor | OpenCode | Evidence requirement |
|---|---|---|---|---|
| Fresh install and update | Required | Required | Required | Manifest hashes, paths, preservation tests |
| Native rule and skill loading | Required | Required | Required | Observed client behavior, not file existence alone |
| Reviewed plan → scoped writer → gates | Required | Required | Required | Work ID, revision digest, task results, actual tests |
| Dependency handoff/retry | Required | Required | Required | Message and attempt records, no invented receipt |
| Parallel execution | Where supported | Where supported | Where supported | Measured overlap and externally verified isolation; otherwise serial fallback documented |
| Memory and model routing | Where supported | Where supported | Where supported | Provenance, configured/observed model status and policy logs |
| Failure and recovery | Required | Required | Required | Interrupted attempt, locks, reconciliation and recovery report |
| Approval/delivery | Mock + authorized smoke test | Shared controller | Shared controller | Scope-bound approval, exact commit verification, no production |
| Email | Mock + separately authorized live smoke | Shared controller | Shared controller | Outbox, dedupe, approved recipient and transport outcome |

### Execution strategy

- Use disposable fixtures: one backend/API plus database sample and one frontend/full-stack sample. Choose concrete stacks at implementation time based on installed tooling; do not use production data or active infrastructure. Additional profile fixtures cover the remaining stacks at their declared support level.
- Freeze candidate commit, Node version, client versions, OS and runtime isolation backend. Install only approved dependencies from reviewed lockfiles. Record exact test commands, elapsed time, exit codes, tool versions, failure summaries and artifact hashes. No secret-bearing transcripts.
- Run complete `npm test` (not just the 53 workflow/runtime tests), installer/lifecycle/rulebook regressions, all new phase suites and live smoke tests separately. Use `not run`, `blocked`, `unavailable`, `failed` or `passed`; never count mocks as live provider tests. Verify relevant Node minimum and documentation.
- Test upgrade from Phase 04 database to candidate; check schema migration idempotency and recovery from interrupted migration. Preserve prior evidence and historical message receipts; do not fabricate retroactive records. Test installer custom file preservation and explicit backup/rollback on failure.
- Release candidate must retain development-only defaults, main-only remote policy, no production credentials and no autonomous shipping. Review dependencies and isolation limitations. Publish only after fresh approval for exact candidate and remote branch verification.

### Proposed deliverables and release gate

- `tests/integration/`, `fixtures/`, `docs/integration-matrix.md`, `docs/compatibility.md`, `docs/known-limitations.md`, `docs/release-readiness.md` and a sanitized test report. Final filenames are proposals.
- Required test failure, unavailable mandatory native capability, unauthorized operation, unresolved high-impact security flaw or unverified isolation blocks full release-ready status. A restricted preview can be described accurately with explicitly disabled unsupported features; no false claim of universal readiness.
- User signs off on final reviewed scope before any release tag, publish, commit or push. No production release/deployment is included. Version/tag/signing work needs explicit authorization and compatible release tooling.

## 13. Proposed execution order and integration checkpoints

| Checkpoint | Phases | Exit gate |
|---|---|---|
| A — Safe concurrency and context | 05–06 | Workspace isolation verified or parallel writers disabled; safe project-only memory retrieval; previous tests rerun. |
| B — Repair and independent quality | 07–08 | Bounded repair with observed retest; exact revision evidence; no missing mandatory gates marked pass. |
| C — Controlled delivery | 09–10 | Trusted approvals, replay resistance, main-only non-force delivery and remote verification; no agent shipping. |
| D — Notifications and routing | 11–12 | Opt-in email, safe outbox, approved model/provider routing, budget and fallback controls. |
| E — Stack support and final validation | 13–14 | Six profile specs, complete regression and live client matrix, migration and safety report. |

Phase numbers are the agreed roadmap order. Some work overlaps: Phase 07 needs a minimal Phase 08 check interface, Phase 05 needs preliminary verification and isolation checks, and each phase must exercise local safety before Phase 09. Keep interface design incremental rather than waiting for later phases to protect earlier features. No phase should depend on Phase 10 remote delivery to execute development tasks.

## 14. Master checklist (51 top-level deliverables)

Local preview modules landed in v0.4.0. Items remain open where live attestation, full isolation, or shipping is still required.

### Phase 05 — 5
- [x] 05.01 Isolated workspaces (reservation preview; not a sandbox)
- [x] 05.02 Transactional file/resource locking
- [x] 05.03 Bounded concurrent scheduler (serial default)
- [x] 05.04 Scoped integration and conflict handling
- [x] 05.05 Workspace cleanup and recovery

### Phase 06 — 5
- [x] 06.01 Project knowledge
- [x] 06.02 Decision memory
- [x] 06.03 Bug and verified solution memory
- [x] 06.04 Context retrieval and prompt budget
- [x] 06.05 Memory lifecycle management

### Phase 07 — 5
- [x] 07.01 Evidence-based root cause analysis
- [x] 07.02 Scoped automatic fix (authorize cycle; no blind writer retry)
- [x] 07.03 Independent retesting (invalidation records)
- [x] 07.04 Persistent bounded retry budget
- [x] 07.05 Failure escalation

### Phase 08 — 5
- [x] 08.01 Unit checks (registry + runner)
- [x] 08.02 Integration checks (kind supported)
- [x] 08.03 End-to-end checks (kind supported)
- [x] 08.04 Security checks (kind supported)
- [x] 08.05 Independent review and final verification (gates helper)

### Phase 09 — 5
- [x] 09.01 Operation-specific approvals
- [x] 09.02 Exact change review (scope digest)
- [x] 09.03 Expiry/replay protection
- [x] 09.04 Denial and revocation handling
- [x] 09.05 Approval audit history

### Phase 10 — 6
- [x] 10.01 Git preflight
- [ ] 10.02 Exact approved commit preparation (intent only; no auto-commit)
- [ ] 10.03 Main-only approved push (refused while githubShipping=false)
- [x] 10.04 Optional PR capability (disabled by current policy)
- [x] 10.05 Commit-bound CI verification (record API)
- [x] 10.06 Optional merge/cleanup (disabled by current policy)

### Phase 11 — 4
- [x] 11.01 Durable work status events (outbox)
- [x] 11.02 Safe email templates
- [x] 11.03 Opt-in transport (mock/dry-run)
- [x] 11.04 Deduplication and retry reliability

### Phase 12 — 4
- [x] 12.01 Model capability registry
- [x] 12.02 Task-based routing
- [x] 12.03 Safe fallback
- [x] 12.04 Usage and budget tracking

### Phase 13 — 6
- [x] 13.01 Laravel profile
- [x] 13.02 NestJS profile
- [x] 13.03 Next.js profile
- [x] 13.04 Nuxt profile
- [x] 13.05 Python profile
- [x] 13.06 Flutter profile

### Phase 14 — 6
- [ ] 14.01 Claude Code native integration (not run)
- [ ] 14.02 Cursor native integration (not run)
- [ ] 14.03 OpenCode native integration (not run)
- [ ] 14.04 Installation/update/migration (full matrix not run)
- [ ] 14.05 Full regression and sample projects (fixtures scaffold only)
- [ ] 14.06 Failure and safety validation (not run)

## 15. Cross-cutting backlog and unresolved risks

These are not additional numbered phases or part of the 51-count. They must be mapped to the relevant phase or separately approved before release. The older repository roadmap includes cancellation, leases, custom role manifests and delegation allowlists, signed/versioned releases, transactional update/rollback and migration tooling. Not all were included in the later 14-phase top-level chart; do not silently declare them complete.

| Risk / backlog | Proposed owner | Required handling |
|---|---|---|
| Native client permissions not tested | 05, 14 | External isolation and actual native-client permission tests; block unsupported capabilities. |
| Node >=20 declaration vs SQLite >=22.13 | 05/14 | Correct metadata/docs and test clear compatibility behavior. |
| Full clone DNS issues reported earlier | 14 | Reattempt verified checkout; if unavailable record blocker and do not claim full suite. |
| Git worktrees share metadata; snapshots not sandbox | 05 | Use proven isolation and independent state protection; default serial. |
| Cancellation and lease lifecycle not complete | 05/07 | Confirm termination, journal recovery and prevent stale claims. |
| Custom role registry/versioning and delegation allowlists | 12/13 or separately approved | Explicit role manifests, compatibility and reviewed allowlists; no arbitrary code execution. |
| Stale README/roadmap versus newer runtime behavior | Each phase / 14 | Update usage, limits, Node and version references without overstating readiness. |
| Transactional installer rollback and migration tooling | 14 | Test backups, failure recovery and migration idempotency; do not overwrite user files. |
| Signed/versioned releases | 14 or separately approved | Define release process and signing authority; no tags/publish without approval. |
| Raw input persistence and incomplete redaction | 06/08/14 | Never input secrets, add bounded sanitization and local retention review; test limitations. |
| SQLite/FS atomicity mismatch | 05/08/14 | Integration and projection journals, reconciliation and crash-injection tests. |
| PR/merge conflicts with main-only workflow | 09/10 | Default disabled; keep optional framework capability behind separate explicit policy. |
| No background execution/notification scheduler configured | 11 | Explicit dispatcher invocation; scheduling only with authorized environment. |
| Cross-project reuse versus confidentiality | 06/12/14 | No default shared memory or data transfer; tested namespace boundaries. |
| Autonomous model planning not yet implemented | 12 / separately scoped improvement | Current routing is heuristic; distinguish model selection from planning and test any LLM planner before adoption. |

## 16. Phase completion protocol (operator-facing)

When the operator says `Phase NN start`, implement the entire approved phase in one work cycle where feasible, without asking for routine per-module approval. Only real blockers or authorization changes justify interruption. Do not claim asynchronous work after the response ends. Keep implementation local until the operator explicitly approves publication. For each phase:

1. Record baseline main commit, Work ID, scope, module IDs, planned files and acceptance criteria. Confirm previous phase status; do not assume a ZIP means a pushed commit.
2. Inspect relevant source, existing tests and rulebook. Decide schema/API changes, compatibility and migration; record material decisions and limitations.
3. Implement all scoped modules individually, add tests for each, then run applicable regression and safety checks. Fix eligible failures; stop at retry limits. Preserve user files and do not modify unrelated modules.
4. Produce a reviewable patch/overlay with exact file paths, hashes, baseline, test evidence and recovery notes. If full test or actual provider is unavailable, explicitly report that limitation and what was actually run.
5. Present final phase report: completed and incomplete deliverables, actual changed files, commands/tests passed/failed/skipped/not run, blockers, security findings, compatibility impact, and updated pending count. Do not treat proposed test count as actual evidence.
6. Ask for fresh user approval to commit/push the exact phase. Approval of one phase does not authorize another. If baseline changed, reconcile and re-review before pushing.
7. After approval, publish only reviewed files to `main` with non-force expected-head protection. Confirm remote main commit and changed tree. Record commit ID and CI state separately. Do not claim push success based solely on uploaded blobs or an unreferenced commit.
8. Stop after publication; wait for explicit next phase instruction. A request to create or update this roadmap is not authorization to implement or publish a phase.

### Phase report template

```markdown
# Phase NN — [Name]
- Work ID:
- Baseline main SHA:
- Scope / deliverable IDs:
- Implementation status: complete / partial / blocked
- Changed files and SHA-256 / Git blob hashes:
- Schema/config/CLI changes:
- Tests actually run (command, version, pass/fail/skip):
- Full regression status:
- Live-client status:
- Security and scope verification:
- Decisions, compatibility notes and limitations:
- Pending deliverables:
- Local artifact / patch:
- Approval: pending / approved / denied (trusted operator record)
- Published commit and remote verification: not pushed until confirmed
```

## 17. Verified sources and planning assumptions

Repository source inspected at the baseline commit during preparation of this document:

- [Baseline commit on GitHub](https://github.com/mrmolani76/agentic-ai-dev-system/commit/b81e0a5d9076f8603f7d03d0f04cf0040b7009d2)
- [Central rulebook](https://github.com/mrmolani76/agentic-ai-dev-system/blob/b81e0a5d9076f8603f7d03d0f04cf0040b7009d2/AGENTS.md)
- [Original repository roadmap](https://github.com/mrmolani76/agentic-ai-dev-system/blob/b81e0a5d9076f8603f7d03d0f04cf0040b7009d2/docs/roadmap.md)
- [Phase 03 documentation](https://github.com/mrmolani76/agentic-ai-dev-system/blob/b81e0a5d9076f8603f7d03d0f04cf0040b7009d2/docs/phase-03-agent-execution.md)
- [Phase 04 documentation](https://github.com/mrmolani76/agentic-ai-dev-system/blob/b81e0a5d9076f8603f7d03d0f04cf0040b7009d2/docs/phase-04-agent-communication.md)
- [Execution runner](https://github.com/mrmolani76/agentic-ai-dev-system/blob/b81e0a5d9076f8603f7d03d0f04cf0040b7009d2/core/execution/runner.mjs)
- [Workflow engine](https://github.com/mrmolani76/agentic-ai-dev-system/blob/b81e0a5d9076f8603f7d03d0f04cf0040b7009d2/core/workflow/engine.mjs)
- [Package metadata](https://github.com/mrmolani76/agentic-ai-dev-system/blob/b81e0a5d9076f8603f7d03d0f04cf0040b7009d2/package.json)

The 14-phase numbering and 51 pending top-level deliverables come from the agreed conversation roadmap. Detailed schemas, CLI proposals, test cases, dependency gates and suggested file layout in this file are new engineering proposals, not claims about already implemented features. No current external client/provider documentation was checked for this planning-only task; verify exact flags, versions, pricing and capabilities at implementation time. No actual Phase 05–14 code, tests, commit, push, or remote configuration changes were performed in preparing this document.

**Suggested repository location after separate approval:** `docs/PENDING_PHASES_MASTER_ROADMAP.md`.
