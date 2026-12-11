# Cursor local Docker Sandboxes backend — development preview

Apply after `agentic-ai-dev-system-cursor-isolation-adapter.patch` (main baseline `307cac4bf6ec8d5dc84f0da91aba1fac33cc0c58`). This is **not** a verified isolation boundary. No sandbox, provider, credentials, functional tests, or GitHub push were used to create this patch.

The standalone `tools/isolation/cursor-sbx-backend.mjs` implements the reviewed launcher's backend contract using the local `sbx` lifecycle: create a uniquely named sandbox with one worker checkout, inspect before executing, explicitly invoke `cursor-agent` rather than default agent startup, remove only the created sandbox, and confirm the sandbox list returns to its reviewed empty baseline. Stdout is withheld until removal confirmation. Uncertain creation, execution or cleanup returns 125; inspect the dedicated host before any retry. Outer controller timeout can kill this launcher before cleanup; no automatic recovery or guarantee of descendant termination in that case.

Install the backend outside the target project, with adjacent `<backend>.json`, then pin its executable digest in the previous adapter configuration. Use a dedicated non-root Linux operator and a private dedicated HOME with a reviewed local sandbox daemon. No cloud handoff, global policy writes, secret configuration, or automatic login. Dedicated host must have no other sandbox controllers or sessions. Config exact keys:

```json
{
  "sbx": "/opt/aid/sbx",
  "sbxSha256": "<64 hex>",
  "audit": "/opt/aid/reviewed-sbx-inspection-auditor",
  "auditSha256": "<64 hex>",
  "home": "/home/aid/sbx-home",
  "models": ["reviewed-model"],
  "template": "reviewed/cursor@sha256:<64 hex>",
  "versionSha256": "<64 hex>",
  "policySha256": "<64 hex>",
  "settingsSha256": "<64 hex>",
  "emptyListSha256": "<64 hex>",
  "reviewedExclusiveHost": true,
  "reviewedCredentialScope": true,
  "allowSourceEgress": true
}
```

Review raw JSON bytes (including final newline) from `sbx --no-input version --format json`, `sbx --no-input policy ls --json`, `sbx --no-input settings ls --format json` and `sbx --no-input ls --format json` while the dedicated host is empty. Pin their SHA-256 values only after independently checking exact versions, default-deny policy, narrowly approved Cursor destinations/methods, no interactive approval bypass, disabled SSH forwarding, no GitHub or other unrelated credentials, and no extra tools/host helpers. Hashes detect drift, not policy safety. Different CLI versions or nondeterministic output block launch. Verify support for digest-pinned `--template` on the installed CLI; do not fall back to mutable templates. No arbitrary `--kit`, ports, clone, additional workspace or `--cloud` arguments.

**Reference auditor available in the subsequent auditor patch; real installed-schema profile is not supplied.** See `cursor-sbx-auditor.md` for the revised contract and limitations. The original contract described below is superseded by that patch. It receives one JSON object on stdin `{name,workspace,inspect}` and must parse the real installed version's `sbx inspect NAME --format json` schema fail-closed. It must independently verify the sandbox identity, exact mounted host checkout and guest path, expected immutable kit/image and agent binary, no additional mounts/ports/sessions/host helpers/MCP/SSH/credential exposure, and effective network policy including default denial and the reviewed Cursor-only scope. It must reject ambiguous or unknown schema, missing fields, unapproved rules and anything not proven. Only on success return exactly `{ "approved":true,"name":"...","hostWorkspace":"...","guestWorkspace":"/absolute/path" }`. Do not implement the auditor as unconditional success or reuse a generic allow-all policy. The backend checks its external digest, not its semantics. Operator attestation is not runtime security evidence.

The host credential proxy is documented by Docker, but raw-token protection, effective egress and policy drift during execution, actual selected models and costs, sandbox cleanup/timeout behavior, CLI argument compatibility, and command exit handling must be validated with synthetic source and separately authorized credentials. Offline verification remains the prior adapter's separate offline launcher. No production use. Cursor isolation remains partial until auditor, dedicated environment, and live security tests are available.

References: https://docs.docker.com/reference/cli/sbx/create/ ; https://docs.docker.com/reference/cli/sbx/exec/ ; https://docs.docker.com/reference/cli/sbx/inspect/ ; https://docs.docker.com/reference/cli/sbx/rm/ ; https://docs.docker.com/ai/sandboxes/agents/cursor/ ; https://docs.docker.com/ai/sandboxes/configuration/credentials/ .
