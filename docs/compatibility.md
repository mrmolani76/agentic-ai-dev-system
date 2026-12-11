# Compatibility

| Component | Requirement | Notes |
|---|---|---|
| Installer / agent files | Node.js >= 20 | `package.json` engines |
| Workflow / SQLite commands | Node.js >= 22.13 | `node:sqlite` (DatabaseSync) |
| OS | POSIX preview | Windows not attested |
| Clients | OpenCode, Claude Code, Cursor | Live native behavior not run in this preview |
| Delivery | `githubShipping: false` default | Live push refused |
| Email | mock / dry-run default | No credentials in repo |
