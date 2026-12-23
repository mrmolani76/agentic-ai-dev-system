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

## Planning and management specialists

- task-planner: dependency-planning, acceptance-mapping
- issue-manager: issue-triage, issue-drafting
- pr-manager: change-summary, pr-readiness
- agent-evaluator: evidence-audit, result-scoring
- workflow-optimizer: workflow-analysis, optimization-proposal

Read-only advisory roles; remote issue and PR publication remains separately authorized. Runtime compatibility must be verified before merge.

## Code quality specialists

- code-explorer: code-mapping, dependency-tracing
- code-simplifier: complexity-analysis, simplification-plan
- refactor: refactor-planning, behavior-preservation
- build-error-resolver: build-diagnosis, repair-proposal
- dependency-manager: dependency-audit, upgrade-planning
- silent-failure-hunter: error-path-audit, failure-evidence
- technical-debt: debt-inventory, debt-prioritization

These roles are read-only advisors; implementation is assigned to existing authorized writers. Runtime verification pending.

## Technology specialists

- laravel: architecture-review, security-review
- php: language-review, compatibility-review
- nuxt: ssr-review, integration-review
- vue: component-review, reactivity-review
- typescript: type-review, contract-review
- node-js: service-review, runtime-review
- react: component-review, state-review
- next-js: rendering-review, routing-review
- python: language-review, service-review
- flutter: widget-review, platform-review

Read-only technology advisors; select only when scoped project evidence identifies the technology. Runtime verification pending.

## Advanced testing specialists

- tdd: red-green-refactor, test-contracts
- e2e-testing: journey-mapping, e2e-evidence
- api-testing: contract-testing, negative-testing
- regression-testing: impact-analysis, regression-selection
- accessibility-testing: accessibility-audit, assistive-testing

Read-only test planning and evidence review; independent Tester executes authorized checks. Runtime verification pending.

## Infrastructure specialists

- docker: container-review, local-compose-review
- deployment: release-readiness, rollback-planning
- cloud: architecture-review, cloud-risk-review
- monitoring: telemetry-review, alert-planning
- cross-platform: platform-audit, compatibility-planning

Read-only development advisors; no deployment, production access or cloud mutations. Runtime verification pending.

## Business and product specialists

- seo: crawlability-review, metadata-review
- product: requirement-discovery, feature-prioritization
- specification-miner: behavior-extraction, specification-mapping
- knowledge: knowledge-indexing, documentation-audit

Read-only advisors; no publishing, remote mutations or unapproved scope changes. Runtime verification pending.
