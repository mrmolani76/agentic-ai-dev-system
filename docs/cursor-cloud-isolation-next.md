# Cursor cloud isolation — opt-in adapter preview

Baseline: main `307cac4bf6ec8d5dc84f0da91aba1fac33cc0c58`. Additive patch, untested. Cursor uses its own service and authentication, not the phase-17 Anthropic/OpenAI JSON gateway. Do not route native Cursor through that gateway or enable unrestricted host networking.

`tools/isolation/cursor-reviewed-launcher.mjs` provides a standalone external launcher adapter for the existing scheduler contract. It only forwards the framework's exact Cursor agent CLI argument shape, requires an explicitly selected allowlisted model, refuses fallback to other native clients, and sends independent commands to a separately pinned **offline** launcher. It strips inherited environment credentials, checks external executable digests and ownership, and refuses unsafe paths. Install it outside the project and pin its digest in `parallelLauncherSha256`; never set `isolationVerified` based only on this file.

The adapter **does not implement the sandbox backend**. Before enabling it, an operator must supply and independently review an external backend executable implementing `--workspace ABSOLUTE_CHECKOUT -- agent ARGS...`. The backend must use one isolated workspace per invocation, enforce default-deny outbound network policy with reviewed Cursor service destinations, provision host-managed credentials without exposing raw tokens to workers, forbid additional host mounts, cloud handoff, Git operations and external actions, and report exit only after the worker and its descendants are stopped. Return 125 on uncertainty. It must never execute the command directly on the host. No backend or credential is shipped or enabled. Explicit model selection requires runtime model routing or an equivalent reviewed configuration yielding `--model`.

Docker Sandboxes is a candidate backend, not an implemented dependency. Its official Cursor documentation describes local sandbox support and proxy-managed authentication; the official credentials guide describes host-side injection. The default agent startup can include `--yolo` (depending on installed version); never use the default startup as a safety boundary. A vetted backend would need to explicitly control the launch command, sandbox lifecycle, workspace mounting, kit/version, policy, credentials, cleanup and exact exit semantics. Verify the installed product/version and independently audit actual settings. No automatic changes to global policy or credential store.

External `<launcher>.json` example (placeholders, deliberately not usable as-is):

```json
{
  "backend": "/opt/aid/reviewed-cursor-backend",
  "backendSha256": "<64 hex>",
  "offlineLauncher": "/opt/aid/reviewed-offline-launcher",
  "offlineLauncherSha256": "<64 hex>",
  "models": ["reviewed-model"],
  "allowSourceEgress": true,
  "reviewedIsolation": true,
  "reviewedHostManagedCredentials": true,
  "reviewedDefaultDenyEgress": true
}
```

All review booleans are operator attestations, not runtime proof. The backend controls the actual isolation and can ignore arguments; this adapter cannot prove enforcement. Host-managed credential protection, endpoint policy, model restrictions inside the backend, budget enforcement, data disclosure, process termination and offline check isolation require live validation with synthetic data and separately authorized credentials. No provider calls or tests executed. Cursor cloud isolation remains partial until backend implementation and verification.

References: https://docs.docker.com/ai/sandboxes/agents/cursor/ ; https://docs.docker.com/ai/sandboxes/configuration/credentials/ ; https://docs.docker.com/ai/governance/local/network-rules/ ; https://docs.docker.com/reference/cli/sbx/exec/ .
