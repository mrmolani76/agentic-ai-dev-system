# Native client variants

One canonical set of 14 agent roles and 28 skills; adapters render native agent frontmatter and install skills into the selected project directory.

- OpenCode V2: .opencode/agents and .opencode/skills. Existing native permissions retained.
- Claude Code: .claude/agents and .claude/skills. Tool allowlists and default permission mode; no bypass.
- Cursor: .cursor/agents and .cursor/skills. Read-only flags for analysis/review roles.

Use ai-agents init --variant claude (or cursor or opencode). Default is opencode. Updates remember the variant. Existing project files are preserved; a variant switch is intentionally refused until migration is implemented. Use native clients for Claude/Cursor and request the aid-supervisor role. `ai-agents start` proposes a plan for any installed variant; `execution run` dispatches through the selected variant adapter. No automatic cross-client orchestration.

Native permissions are not equivalent between clients. Prompt restrictions do not enforce sandboxing, and existing client settings can affect tools. Use isolated local workspaces without production credentials. Native loading, permissions and delegation still require end-to-end testing.

References: https://code.claude.com/docs/en/sub-agents ; https://cursor.com/docs/subagents ; https://opencode.ai/docs/agents/
