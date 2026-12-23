# Compatibility

| Component | Requirement | Notes |
|---|---|---|
| Framework and installer | Node.js >= 22.13 | Runtime uses `node:sqlite` (DatabaseSync) |
| OS | POSIX preview | Windows not attested |
| Offline isolation example | Linux, trusted Docker daemon, pinned prebuilt image | No network or cloud credentials; untested |
| Clients | OpenCode, Claude Code, Cursor, Codex adapter | Codex agent TOML and Skills paths are documented; native Codex loading/execution has not been run. A separate `codex exec` uses its own CLI configuration, not the VS Code session permissions. A reviewed external isolation launcher is still required. |
| Delivery | `githubShipping: false` default | HTTPS GitHub origin, fresh approvals; live push not tested |
| Email | mock / dry-run default | Optional local MTA; live acceptance not tested |
