# Native client variants

One canonical set of 14 agent roles and 28 skills; adapters render native agent instructions and install skills into the selected project directory.

- OpenCode V2: .opencode/agents and .opencode/skills. Existing native permissions retained.
- Claude Code: .claude/agents and .claude/skills. Tool allowlists and default permission mode; no bypass.
- Cursor: .cursor/agents and .cursor/skills. Read-only flags for analysis/review roles.
- Codex: .codex/agents/*.toml and .agents/skills. Requires an existing AGENTS.md, which the adapter treats as external and never manages. The Codex adapter has fixture coverage only; native client behavior is not attested.

Use ai-agents init --variant claude (or cursor, opencode, or codex). Default is opencode. Updates remember the variant. Existing project files are preserved; a variant switch is intentionally refused until migration is implemented. Use native clients for Claude/Cursor and request the aid-supervisor role. Codex execution uses `codex exec` with the selected role contract and read-only/workspace-write sandbox mode. `ai-agents start` proposes a plan for any installed variant; `execution run` dispatches through the selected variant adapter. No automatic cross-client orchestration.

Native permissions are not equivalent between clients. Prompt restrictions do not enforce exact writer paths. Codex agents inside a Codex session inherit that session's sandbox and approvals; a separate `codex exec` process uses its own CLI configuration and the adapter's explicit sandbox flag. Use isolated local workspaces without production credentials. Native loading, permissions and delegation still require end-to-end testing.

References: https://developers.openai.com/codex/subagents/ ; https://developers.openai.com/codex/skills/ ; https://code.claude.com/docs/en/sub-agents ; https://cursor.com/docs/subagents ; https://opencode.ai/docs/agents/
