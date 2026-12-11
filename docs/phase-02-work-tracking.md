# Phase 02 — Work Tracking System

Based on main commit `10fa4229b3ee7007516b5c7cb063571b06f82a49`. Requires Node.js 22.13+ for `node:sqlite`; the existing package's Node 20 minimum is sufficient only for the older installer, not workflow commands.

## Start in a development project

After applying this overlay to the framework and running `npm link` there, from the installed target project:

```sh
ai-agents work init
ai-agents work create plan.json
ai-agents work claim WORK-ID 2
ai-agents work finish WORK-ID TASK-ID CLAIM-TOKEN passed "Observed test output"
ai-agents work note WORK-ID note.json
ai-agents work status WORK-ID
ai-agents work report WORK-ID
ai-agents work sync
```

Replace placeholders with returned IDs/tokens. `ai-agents work` checks the installed development policy. The standalone operator CLI is also available as `node /path/to/framework/core/workflow/cli.mjs COMMAND ...` and does not enforce client permissions; use only on an authorized local development project. `recover WORK-ID TASK-ID CLAIM-TOKEN --confirmed-stopped` remains available. Never expose claim tokens in logs or reports. Do not repeat a committed command after a projection error; the CLI returns the committed result, and `sync` regenerates files once the conflict is resolved.

Example `plan.json` (adapt objectives and acceptance criteria to the project):

```json
{"instruction":"Implement a local feature","tasks":[{"id":"build","role":"backend","objective":"Implement feature and acceptance criteria","deps":[],"writer":true},{"id":"test","role":"tester","objective":"Run independent tests","deps":["build"],"writer":false},{"id":"review","role":"reviewer","objective":"Review changes","deps":["build"],"writer":false},{"id":"security","role":"security","objective":"Review security","deps":["build"],"writer":false}]}
```

Example `note.json`:

```json
{"kind":"changes","title":"Local implementation","detail":"Changed feature behavior; evidence recorded separately","taskId":"build","paths":["src/feature.js"]}
```

Notes support `bugs`, `changes`, `decisions`, `testing`, `ci-reports`, `approvals`, `logs`, `memory`, and `handoffs`. `taskId` and `paths` are optional. Records are append-only through this interface; approval records are not permission grants. Curated memory is manual, not autonomous retrieval. Agent runtime must call the tracking interface in a future phase; there is no interception of agent tools or automatic detection of changed files, bugs or test runs yet.

## Generated project records

```
.ai-agents/workflow.sqlite     # authoritative workflow + note data
work/
  PLAN.md                     # all registered work plans and task dependencies
  SUMMARY.md                  # counts and links to work records
  MEMORY.md                   # curated memory and decision notes
  TEMPLATE.md                 # work record schema
  todo/INDEX.md
  inprogress/INDEX.md
  completed/INDEX.md
  blocked/INDEX.md
  bugs/INDEX.md
  changes/INDEX.md
  decisions/INDEX.md
  testing/INDEX.md
  ci-reports/INDEX.md
  approvals/INDEX.md
  logs/INDEX.md
  memory/INDEX.md
  handoffs/INDEX.md
  agent-runs/INDEX.md
  agent-runs/tracker/WORK-<uuid>.md
```

The status folders contain generated indexes linking to a single canonical report rather than duplicate/moved work files. Pending tasks in work that has already started remain in the in-progress index. Completed means the scheduler accepted passing evidence for every task, not that the tracker independently ran tests or approved shipping. The existing legacy `engine.exportReport` API and previous `work/agent-runs/WORK-*.md` files are untouched; the workflow CLI now points to the new tracker report.

Every successful workflow CLI command refreshes the Markdown projection, including when reopening older workflow databases. Library callers use `new WorkTracker(engine).sync()` explicitly. SQLite transactions serialize snapshots and workflow writers; each Markdown file is atomically replaced, but the directory as a whole is not atomic. If interrupted, run `sync` again. The tracker refuses symlink paths, unrelated files, and locally edited generated files rather than overwriting them. Back up and move conflicting files manually before resynchronizing. The ownership digest detects accidental edits, not malicious tampering; this is not a filesystem sandbox. Do not run concurrently with untrusted processes editing the report directory.

Privacy: keep `.ai-agents/` and generated `work/` files local (use target project's `.git/info/exclude` or carefully reviewed `.gitignore` entries). Never input secrets, tokens, personal data, or private reasoning into plans, evidence, or notes. The SQLite database stores input as provided. Markdown has only a best-effort display redaction filter, not a complete secret scanner. Review before sharing or committing. Full report rebuilds are intended for small/medium local projects; incremental exports, retention, and stronger redaction are future work.

## Verification

Run `node --test tests/work-tracker.test.mjs tests/workflow-engine.test.mjs` from the framework root. The overlay was tested on Node 22.16.0 using the verified baseline workflow files. Full installer/native-client testing remains pending because the local Git checkout could not be fetched (DNS unavailable). No GitHub changes are made by applying this overlay.
