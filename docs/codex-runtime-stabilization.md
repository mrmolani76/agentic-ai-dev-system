# Codex runtime stabilization (Pass 4 — offline candidate)

The framework can render Codex agent TOML and build a non-interactive CLI invocation; it has not attested native agent loading or execution. The adapter references the installed role as a task contract in the prompt. This is not a native subagent dispatch or an OS security boundary. A reviewed external isolation launcher remains required; do not execute generated plans on the strength of these fixtures.

## Changes

- `codex --ask-for-approval never exec --ephemeral --color never --sandbox read-only|workspace-write` explicitly requests non-interactive denial of escalation, no persisted session rollout, and uncolored final-message stdout. The existing strict result parser and observed-change audit remain in force. This does not override organization policy or prove effective isolation. No approval/sandbox bypass, ignored rules or hooks flags are introduced.
- Codex command construction validates known roles, read/write classification and exact valid nonempty writer scopes before constructing the invocation. The role instruction path cannot be supplied by an arbitrary role string. A custom read-only specialization still cannot become a writer.
- Native executable lookup supports Windows `.exe` naming and case-insensitive PATH keys while retaining absolute PATH-directory lookup and shell-free spawning. `.cmd`, `.bat`, `.ps1` and `.com` wrapper inputs are refused on Windows. A native executable must be made available through a reviewed PATH. No wrapper execution fallback, download, installation or environment modification is performed. Windows native launch and process-tree termination remain unverified.
- Codex TOML rendering escapes DEL and rejects ill-formed Unicode, missing developer instructions and unknown core roles. LF and CRLF input still render identically. No native permission settings are granted. Existing managed-file digest and collision checks remain unchanged; review the update preview before replacing managed outputs.

## Documentation basis

- [Codex CLI reference](https://developers.openai.com/codex/cli/reference): documented global approval option and `exec` color, ephemeral and sandbox flags.
- [Codex non-interactive mode](https://developers.openai.com/codex/noninteractive): final message on stdout and progress on stderr. Structured-output schema support is documented, but this pass does not add a schema-file dependency or assume that file is accessible inside a reviewed launcher.

## Verification and limits

Run `node --test tests/start-proposal.test.mjs tests/pass2-compatibility.test.mjs tests/pass3-security.test.mjs tests/pass4-codex.test.mjs` and `npm test` in the full checkout on Node.js 22.13 or newer. Offline focused tests exercise argument construction, invalid scope refusal, executable naming, Unicode escaping and strict result parsing with a local Node fixture. In an isolated partial source copy on Linux/Node.js 22.16.0, the combined focused suite passed 42/42, with no failures or skips. An independent Python standard-library TOML parse accepted a rendered Unicode and control-character fixture. No new package dependency was introduced.

The original source hashes of the two changed existing files were matched to the development branch. A full checkout was unavailable (GitHub DNS resolution failed in the local test environment), and no Codex CLI executable was installed there. Full installer/CLI regression, actual Windows binary resolution, native version/flag acceptance, skills discovery, native delegation, hooks and MCP configuration, external isolation and credentials/egress confinement remain unverified. No provider call, generated execution plan, migration or application test was run. Use a separately approved, disposable target checkout and reviewed launcher for any later live validation.
