# Phase 09 — Approval Engine (preview)

```sh
ai-agents approval request BODY.json
ai-agents approval inspect ID
ai-agents approval decide ID --approve
ai-agents approval status WORK
ai-agents approval consume ID OPERATION
```

One-time, expiry-bound approvals. Agents cannot mint grants. Delivery operations still require `githubShipping: true` at consume time.
