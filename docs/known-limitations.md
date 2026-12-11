# Known limitations

- CLI execution requires a reviewed external launcher; the reference Docker launcher is offline and untested. Provider-enabled isolation, OS-level permissions and actual client model selection are not attested.
- Scoped worker integration supports regular-file changes/additions under existing directories; deletes and new directories are not supported by the parallel integrator.
- Automatic repair handles eligible read-only quality-gate failures; uncertain/failed writers and independent command failures require operator review. No full automatic command-failure repair loop.
- Independent verification requires current evidence and explicit registered checks; no live check evidence was collected in this pass.
- Delivery supports separately approved local commit and main-only HTTPS push. No force, PR/merge/delete, or automatic remote release publication. A separately approved signed-tag publication command exists; GitHub Release objects and package publication are not implemented. Live GitHub operation has not been tested.
- Notifications default to dry-run/mock; optional local MTA submission is not proof of inbox delivery. No automatic resend of ambiguous messages.
- Model routing uses configured profiles; no provider billing attestation. Technology profile check registration requires operator review.
- Local signed tags, remote signed-tag publication, and installer rollback are untested; no full crash-durable installer transaction guarantee. Read-only custom specializations, scheduler allowlists, quiescent cancellation and transactional additive schema bootstrap are implemented in preview. Native custom agent installation, client-side delegation enforcement, live cancellation/leases and versioned migration recovery remain open.
- Phase 14 live client matrix cells and regression suite are **not run**.
