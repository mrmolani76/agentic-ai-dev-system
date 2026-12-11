# Agent directory layout

Each of the 14 core roles owns a folder: `agents/<role>/agent.md`. The file contains the full OpenCode role definition, permissions, workflow and handoff contract. Future role-specific skills, templates and tests may live alongside it. The installer maps each definition to the existing `.opencode/agents/aid-<role>.md` filename in consuming projects, preserving compatibility and existing custom agents. Additional files are not installed automatically.
