# Phase 01 — Central Rulebook

Baseline: `43165c40eef1bfe9ed0238dfb52aefa6f5d3e211` (framework v0.3.0).

Run `node /path/to/apply-phase-01.mjs /path/to/framework` from this extracted overlay. It checks package identity and exact source anchors, then adds four files and updates installer and CLI. Apply on a clean local checkout. Review `git diff` and run `npm test`; no commit or push is performed. Existing project rulebooks are never overwritten by the installer: an unmanaged collision must be resolved manually. Existing projects must run the updated framework's `update` before `start`.

The rulebook is shared across all client variants. Native Claude Code/Cursor loading, the real project installer and full regression testing still require a full checkout and installed clients. The policy check only protects `ai-agents start`; native client invocation is not a sandbox. The standalone workflow engine does not yet enforce this new policy, and the complete Markdown work tracker is phase 02. The rulebook describes future work tracking requirements without claiming their implementation.
