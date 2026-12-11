# Phase 17 — restricted provider gateway (development preview)

Baseline: main `89a5d0fa20fd918d899e6904a4e68aa85cb1f756`. The source is an untested reference implementation. It does not attest that any real AI client works, that Docker is a security boundary in the operator's environment, or that the complete phase is finished.

## Boundary and operator review

- The existing offline launcher remains unchanged. The optional `tools/isolation/docker-cloud-launcher.mjs` implements its external launcher argument contract. Install this standalone executable outside the target project. Pin its SHA-256 via `parallelLauncherSha256` and separately review the config and image. Existing `isolationVerified: true` and isolated execution confirmation are still required. Never set the attestation merely because this file exists.
- Only Linux, non-root operator, trusted local Docker daemon and reviewed prebuilt image are supported. The image must be pinned by digest and contain Node at `/usr/local/bin/node`, the reviewed bridge at `/usr/local/lib/aid/provider-bridge.mjs`, the intended native client, and any required client-specific configuration. Prepare it separately; the launcher never pulls an image. Docker and the host operator remain trusted. Do not mount the host socket, home directory, controller database, credential files, SSH keys, or Git metadata into the worker.
- The container retains `--network none`, non-root UID/GID, no extra capabilities, no-new-privileges, read-only root and resource limits. The sole extra mount is a per-invocation host Unix socket. An in-container loopback HTTP bridge relays requests to the socket. Provider keys stay in host memory, not Docker arguments, environment, worker filesystem, or logs. Provider responses and request content are not logged by this gateway. The worker can send approved source/prompt content to the provider via the socket: this is intentional egress, not a DLP guarantee. Review every project's confidentiality and provider data handling independently. Secret filename checks are not comprehensive content scanning.
- The gateway only permits POST to one fixed HTTPS endpoint, using the platform's TLS verification, no redirects or arbitrary destination. It rejects unapproved model names, hosted tools, remote image/file inputs and unknown top-level request fields. Text and client-side function-tool schemas are the supported subset. It caps accepted requests (including invalid requests after initial admission), concurrent requests, body size, response size, output tokens per request and elapsed upstream time. These are per invocation, not project-global quotas or billing attestation. Tool schema data and text can still contain arbitrary project information. Keep provider-side account limits and least-privilege keys.
- Independent verification is distinguished by the controller's `AID_SANDBOX_MODE=check` environment. It always uses offline Docker without the socket or key read. No automatic fallback to unrestricted network, host execution, another provider, or unsupported client. Any uncertain launcher failure returns 125; reconcile the container and worker state before retrying. A force-killed launcher may leave a container or temporary socket directory; host operator must inspect and clean up safely.

## Operator configuration (example only; not enabled)

Create `<external-launcher>.json` next to the trusted executable, owner/root-owned and not group/world writable. The API key is a separate canonical absolute external file, owner/root-owned, mode 0600 or 0400. Keep both outside the project. Example (replace all placeholders, including image digest and model name):

```json
{
  "image": "trusted/image@sha256:<reviewed 64 hex digest>",
  "provider": "anthropic",
  "keyFile": "/operator/secrets/provider-key",
  "models": ["reviewed-model"],
  "maxRequests": 12,
  "maxTokensPerRequest": 4096,
  "allowSourceEgress": true
}
```

The reference supports Anthropic `/v1/messages` and OpenAI `/v1/chat/completions` only. The bridge supplies loopback endpoint variables and placeholder keys to Claude/OpenCode processes. Native client/provider configuration may use unsupported API features (e.g. Responses API, token counting, discovery, OAuth, cache controls, thinking blocks, hosted tools) or ignore endpoint variables. Such requests must fail closed; no compatibility claims are made. Cursor (`agent`) is explicitly refused by this gateway, pending a separately reviewed supported transport. The existing offline path is not a cloud-client solution.

## Remaining validation

Tests in `tests/phase-17-cloud-policy.test.mjs` are authored, not executed. Phase 20/21 must exercise socket mounting and namespace isolation, offline checks, rejected request shapes, model restrictions, credential non-disclosure, network escape attempts, timeouts and cleanup, output limits, actual Claude/OpenCode configurations and a supported Cursor route. Test with synthetic data and separately authorized credentials, not production. A passing policy test is not a security attestation. No live credentials or provider calls were used in this development pass. Project-wide quotas, comprehensive secret scanning, OS/client permission attestation and verified provider-enabled isolation remain open.
