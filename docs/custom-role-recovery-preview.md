# Custom role policy and recovery preview

Baseline: published main `3749363f63f9ad33e4b0c048dda05bcf2119bdf7`. This is an implementation preview; neither the new regression cases nor the live clients have been run.

## Reviewed custom specializations

The operator may configure the following keys in the existing local `.ai-agents/project.json` (merge into the existing development configuration; do not replace it):

```json
{
  "customAgents": [
    {"id":"accessibility-audit","baseRole":"ui-ux","guidance":"Inspect keyboard navigation and accessible names; report source evidence."}
  ],
  "delegationAllowlist": ["analyst","architect","ui-ux","backend","frontend","database","tester","debugger","reviewer","security","performance","devops","documentation"]
}
```

Only read-only `ui-ux` and `performance` base roles may be specialized. The manifest accepts exactly `id`, `baseRole`, and `guidance`. Native custom agent files are generated from the base role; they add no tools, write privileges or nested delegation. Use an existing base agent's result identity (`aid-ui-ux`, for example). The scheduler records the custom profile ID and SHA-256 of its normalized manifest. Mandatory planning and verification roles cannot be removed from the allowlist. A disallowed role causes a plan to fail closed; it is not silently omitted. Existing configuration with a legacy nonempty string list requires manual conversion.

Example `REQUEST.json` for `ai-agents pipeline plan REQUEST.json`:

```json
{
  "instruction":"Review accessibility of the existing screens",
  "roles":[],
  "customAgents":["accessibility-audit"]
}
```

Review and save the generated plan before creating work. The custom task depends on the preceding planned task; standard final gates remain separate. The controller validates manifest identity and digest when creating and reopening a plan, then adds the reviewed specialization to the prompt as data, not a permission override. Changed or removed manifests block execution of the old plan. Create new reviewed work rather than editing stored state. Review configuration under an exclusive operator-controlled checkout; live configuration edits during a run are unsupported.

The allowlist is a controller scheduling restriction, not an enforcement mechanism for native in-client delegation. The installed core role permissions, isolated launcher, and provider/client-level restrictions still apply. Native custom agent installation is implemented in Phase 15; independently verified client delegation enforcement remains open. Do not expose secrets in guidance or objectives. Manual tracker-only work is not native execution.

## Terminal cancellation

After stopping all processes and reviewing the checkout and journals, use:

```sh
ai-agents work cancel WORK-ID --confirmed-stopped-and-reviewed 'Superseded by reviewed work'
```

Cancellation is allowed only at a quiescent project boundary. Active claims, worker reservations, uncertain batches, path locks, controller guards and running repair cycles must be reconciled first. Cancel the original work rather than a repair child. The cancellation is persisted and audited, and subsequent claims, repairs, verification and evidence-bound shipping are refused. A repeated cancellation returns the original record. Existing source edits, results and audit history are preserved. Cancellation does not undo already completed Git operations, revoke already sent mail, or clear unrelated outbox items. It does not terminate workers or automatically reclaim an expired lease. There is no automatic resume; create fresh reviewed work if needed. The tracker projects cancelled work in the blocked folder.

## Schema bootstrap

The base schema and additive phase schema are now created within one SQLite transaction. An error rolls back the schema changes and closes the connection. This is not a versioned migration framework or a full database backup/restore guarantee; interrupted legacy repairs, lease management and migration recovery still require operator review and additional development.
