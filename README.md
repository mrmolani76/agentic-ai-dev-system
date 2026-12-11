# Agentic AI Dev System (v0.1.0)

A standalone, development-only starter for reusable OpenCode V2 agents. Contains 14 core roles, including a supervisor. No application code, credentials or Cloudflare integration.

## Install

Requires Node.js 20+ and OpenCode V2 (configured with your chosen model provider). From this source repository:

```sh
npm link
cd /path/to/your/project
ai-agents init
ai-agents list
ai-agents status
ai-agents start "Analyze this project and propose the next development task"
```

`init` installs namespaced `aid-*` agents under `.opencode/agents`, leaving other agents and existing OpenCode configuration untouched. Project configuration lives in `.ai-agents/project.json`; add `.ai-agents/` to each target project's local ignore rules if it should not be committed. No API keys belong in the project configuration. Use a disposable development checkout with no production credentials or access. Permission rules and prompts are not an OS-level sandbox; existing OpenCode settings and user approvals can affect behavior. Review installed agents before running.

## Updates

After this source is hosted on GitHub, pull an approved release in this central clone (`git pull --ff-only`), then run `ai-agents update` from the target project. The updater refuses locally modified managed agents and preserves custom agents, project configuration and unrelated files. Review updates before running. Removed upstream roles are retained and reported; remove manually after review. Pin releases using Git tags. Do not run installation concurrently; transactional updates and rollback are future work.

## Extend

Add your own OpenCode agent Markdown files under the target project's `.opencode/agents/` directory. The updater does not manage non-`aid-*` files. The supervisor's subagent allowlist must be explicitly reviewed and extended to delegate to custom roles. See [OpenCode V2 agent documentation](https://opencode.ai/docs/agents/) and [CLI documentation](https://opencode.ai/docs/cli/commands/).

## Current limits

The supervisor uses OpenCode's native delegation and a prompt-based lifecycle. The starter does not implement a durable scheduler, automatic writer isolation, runtime-enforced retries or concurrency, SQLite memory, provider routing, GitHub shipping, email, rollback or production controls. The config records intended defaults; only development mode and disabled shipping are checked by the launcher. Do not use this as a security boundary. OpenCode runtime/provider integration has not been tested here. See `docs/roadmap.md`.

## Tests

```sh
npm test
```
