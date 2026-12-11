# Phase 18 — Advanced execution (development preview)

Based on remote main `89a5d0fa20fd918d899e6904a4e68aa85cb1f756`. This patch does not depend on the separate Phase 17 reference launcher patch. No tests or live commands were run during development.

## Scoped integration

The parallel integrator supports exact approved regular-file additions, replacements and deletions. New parent directories may be created only when needed for an approved added file; empty/unrelated directories, directory deletion, file/directory transitions, unsafe modes, case collisions and shared new directory creation by different workers are refused. Deleted file content is backed up outside the worker checkout. Intent records include original and target entries, new directories and backup locations. The final integrated snapshot must match the expected snapshot. An interrupted multi-file apply remains a manual recovery operation; do not blindly retry or clean up retained evidence. Exclusive operator control of the checkout is required.

## Reviewed command-failure repair

From the target project, with the framework source installed separately:

```sh
node /trusted/framework/tools/repair/command-failure.mjs WORK PATHS.json CHECK_RUN --confirmed-isolated-and-failure-reviewed
```

`CHECK_RUN` is the exact failed run ID in the latest completed independent verification session. Review the retained verification workspace and diagnostics first; the recorded summary stores a digest, not raw output. The operator must confirm that the failure reflects a source problem rather than missing tools, credentials, infrastructure, timeout or workspace violations. Only a single known nonzero required unit/integration exit, no expected artifacts, all other checks passed, current passed role gates and unchanged source/definitions are eligible. The scope is the explicit JSON array of previously approved source file paths and excludes tests/configuration/policy using the existing repair scope validator. One debugger child per invocation, shared durable repair budget, fresh tester/reviewer/security gates and a new independent verification session are required. No automatic retry of failed writers or uncertain executions, no bypass of approval or delivery gates. Existing prior repair history requires review. This is an explicit separate CLI entry point, not yet integrated into the default pipeline command. Repeated independent-command repair cycles are not supported. Live compatibility and failure-path tests remain pending.
