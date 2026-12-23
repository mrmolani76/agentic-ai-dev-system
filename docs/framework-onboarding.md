# Framework integration preparation

This is a read-only onboarding step for an existing development project, before installing or updating the agent system. It does not embed an agent runtime in the application, connect to a provider, register verification checks, or enable shipping. Native clients and sandbox live behavior remain unvalidated.

## Prepare the target

Use a separate development Git worktree of the target project. Preserve its existing branches, databases, volumes, rules and custom agents. Confirm isolated test data and a reviewed launcher before any later execution. The source framework requires Node.js 22.13+; use the locally reviewed framework checkout rather than a published npm package.

Before onboarding in a Git checkout, ensure `/.ai-agents/` is ignored and no runtime-state files are already tracked. The installer will block otherwise. Review the existing ignore policy and add the rule manually if needed, either in an approved `.gitignore` change or the repository-local exclude file (in worktrees, locate it with `git rev-parse --git-path info/exclude`). Do not replace either file. Already-tracked state requires a separate index and history review; an ignore rule alone cannot remove it from Git. See [installer security](installer-security.md).

From the target root (after making the `ai-agents` CLI available from the reviewed source):

```sh
ai-agents onboard plan --variant claude
ai-agents onboard plan --variant cursor --module backend --module frontend
ai-agents onboard plan --variant opencode
ai-agents onboard plan --variant codex --module frontend --package-manager pnpm
```

The example module names are placeholders for existing relative directories. The root is always inspected. Without explicit module options, bounded automatic discovery identifies supported module roots (see [Windows and automatic onboarding stabilization](windows-onboarding-stabilization.md)). Explicitly list up to 16 module directories to override discovery. Review any incomplete-discovery warnings. Nested Git checkouts and symlink/traversal paths are refused. Existing installations retain their variant unless the operator prepares a separate migration.

## Read the plan

- `modules`: recognized technology profiles, confidence, candidate checks and their working directories, detected package managers, script names (not script bodies), and profile limitations. Initial profile catalog: Laravel, NestJS, Next.js, Nuxt, Python and Flutter. Unknown or mixed frameworks require manual review; Python is a generic profile, not proof of a particular Python web framework.
- `installation`: the actual installer stages and transaction path validation run in preview mode, with exact destination paths and before/after SHA-256 digests. No target file, directory, SQLite database, journal or agent is created by preview. In an existing Git checkout the installer runs read-only local Git commands to verify runtime-state exclusion; it never runs candidate application checks. It stops on an installer conflict, rather than simulating an unsafe overwrite. A blocked plan can have no installation preview.
- `blockers` / `reviews`: existing managed-file conflicts, invalid or ambiguous markers, missing review steps and project policy. OpenCode, Claude Code, and Cursor install a managed `AGENTS.md`; a pre-existing unmanaged file blocks those variants. Codex requires an existing `AGENTS.md` and treats it as external, leaving it unchanged. Existing CI and native agent policies require review even when they do not collide with installation paths.
- `packageManagers`: detected package-manager names inferred from JavaScript lockfiles. Conflicting lockfiles block onboarding unless an explicit matching `--package-manager` is selected. Selection changes proposed command names only; onboarding never edits or removes lockfiles. All candidate checks still require review.
- `proposalDigest`: fingerprint of this report, not a durable approval, whole-tree digest, or authorization to install. Re-run immediately before separately authorized installation in an exclusive worktree. The report does not prove the checkout is clean or actually isolated. `executionAuthorized` and `liveValidated` are always false.

## After review (not executed by onboarding)

1. Confirm target project, selected client, exact modules, rules coexistence, and backup/database/volume preservation. Do not use production credentials or existing databases for tests. An unknown framework needs manually reviewed checks; do not assume compatibility.
2. After explicit installation approval, run the existing `ai-agents init --variant NAME` (or `ai-agents update` for an existing installation) in that isolated worktree. Keep the controller state local. The installer revalidates conflicts; there is no automatic apply of this proposal.
3. Review a read-only initial task proposal and register a plan through the existing pipeline. Writer scopes must be exact approved project-relative paths; native client and skill configuration paths (including `.codex/` and `.agents/`) are protected. Review project policy, dependencies, environment, and isolation launcher separately.
4. Review candidate commands before registering independent checks. Root-only `profiles plan/apply` remains unchanged; for nested modules use explicit reviewed `verify register` definitions with the `cwd` shown in the onboarding report. Missing scripts need operator decisions. Do not execute package-manager scripts, migrations, builds, or tests merely because they were detected. Existing data must be preserved and test data disposable.
5. Live Claude Code, Cursor and OpenCode behavior, provider access, sandbox termination, and actual external shipping are deferred. Keep these disabled pending separate validation and approval.

The preparation layer is intentionally non-mutating. It does not integrate a specific application or silently adapt existing application rules. The existing source-snapshot credential and file-type restrictions still apply to later execution; do not remove or expose credentials to bypass them.
