# Runtime wiring — proposed first development batch

Base: `5836508c90ae599b9b47451ae412b9ba8a99875d` (v0.4.0).

The execution runner can optionally retrieve reviewed project memory and request
an explicitly client-bound model. The original serial runtime, role contracts,
writer scopes, maximum prompt bytes and disabled shipping remain unchanged.

To opt in, add the following boolean keys to the target project's existing
`.ai-agents/project.json` (merge into the existing object, do not replace it):

```json
{
  "runtimeMemory": true,
  "runtimeModelRouting": true
}
```

Both options default to off. Enable only after reviewing local memory and model
profiles. Register a model with the native client name (`claude`, `cursor`,
`opencode`); for OpenCode use separate provider and model identifiers. Claude
Code and Cursor use their native model identifiers. Reasoning roles require an
explicit reasoning capability in strict routing. No compatible configured model
blocks the attempt; no cross-client fallback or automatic provider switching.
OpenCode's model flag requests the supervisor's model, not proven specialist
identity. Budget checks use existing reported usage only, not live billing.

Memory context uses approved records only, includes provenance, and fits the
existing prompt and adapter argument limits. It remains untrusted context;
approval is not permission to expand scope. Operators must mark stale records;
automatic revision validation remains pending. The patch also corrects the
model registry's empty-string SQL literal and checks verification working
folders by real paths rather than string prefixes.

Status: implementation draft, not executed or tested. Client compatibility,
provider identity, usage attestation, safe concurrent execution, automatic
repair, revision-bound gates, delivery and notification integrations remain
pending. Do not enable on important projects until reviewed and tested.
