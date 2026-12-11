# Agent directory layout

Each role owns `agents/<role>/agent.md` and two specialized skills under `agents/<role>/skills/<skill-id>/SKILL.md`. The installer maps these to `.opencode/agents/aid-<role>.md` and `.opencode/skills/<skill-id>/SKILL.md` respectively. Existing custom agents and skills are preserved. Managed skill changes are tracked by the same hash manifest as agent files. Role definitions allow only their own skill IDs; skills are procedural instructions, not executable tools or a sandbox. OpenCode runtime discovery and enforcement require integration testing. See https://opencode.ai/docs/skills/.

## Skill catalog

- supervisor: task-orchestration, verification-gates
- analyst: requirements-analysis, edge-case-mapping
- architect: architecture-design, contract-design
- backend: api-development, business-logic
- frontend: component-development, api-integration
- database: schema-migrations, data-isolation
- ui-ux: interaction-design, accessibility-review
- tester: test-planning, test-execution
- debugger: root-cause-analysis, regression-repair
- reviewer: code-review, requirement-verification
- security: security-review, authorization-testing
- performance: performance-profiling, query-optimization
- devops: local-environment, ci-validation
- documentation: technical-documentation, work-reporting
