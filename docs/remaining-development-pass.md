# Remaining development pass — batches 05–10 (unvalidated)

Baseline: published main `37c3766de5784648c5b8df9324aa48f7ee293052`. This is implementation, not a test or security attestation. No live client, GitHub operation from the framework, email, container, signing or regression test was executed in this pass.

## Approval and delivery

The operator must stage the exact approved writer paths. Ignore local `work/` and `.ai-agents/` records in the target Git repository; never commit them. Run from an exclusive clean main checkout with no unstaged/untracked non-ignored files. Existing project Git configuration, signing configuration, and credentials must be trusted. Only normal files supported; no filters that change staged bytes, no force, no merges, no PRs. Delivery uses the verified source snapshot and exact index tree; a changed intent requires fresh approval.

```sh
ai-agents delivery prepare WORK --operation local-commit --message 'Implement reviewed work'
ai-agents delivery request INTENT
ai-agents approval decide APPROVAL --approve
ai-agents delivery execute INTENT --approval APPROVAL
```

To push, operator separately sets `githubShipping: true` and `githubRepository: owner/name` in local config (HTTPS origin must match). Agent execution remains disabled while shipping is enabled. Prepare operation `push`, request and approve a new intent, execute. Only a single non-merge commit directly following remote main is supported. Remote HEAD is checked before and after; never force. Do not retry uncertain operations; inspect state then explicitly reconcile the controller guard. External Git config and checkout concurrency are trusted operator prerequisites, not sandbox enforcement. `delivery ci INTENT` explicitly retrieves exact remote check runs via installed/authenticated `gh`; missing checks are not pass. No CI daemon. No remote writes were performed by this implementation session.

## Email

Default is dry-run or mock; mock is recorded as `mocked`, not sent. For live local-MTA submission configure `emailTransport: "sendmail"`, `emailShipping: true`, absolute reviewed `sendmailPath` outside project, and `emailFrom`. Enable recipient/event preferences, preview one outbox item, then `notify dispatch --id ID --execute --confirm-live`. MTA acceptance is not inbox delivery. Uncertain sends are retained and must be reconciled; automatic resend is not implemented. Workflow notification queueing is opt-in with `workflowNotifications: true`; no automatic live dispatch. No credentials in source. Test MTA compatibility before enabling.

## Technology and workflow

`pipeline plan REQUEST.json` includes technology candidates, without expanding writer paths or automatically granting authority. `pipeline create PLAN.json` persists reviewed work. `profiles plan WORK` yields an exact proposal digest and candidate IDs. `profiles apply WORK REVIEW.json` (also `pipeline profile-review`) registers explicitly selected candidates; review file shape is `{ "proposalDigest": "...", "checks": [{"id":"...","required":true,"expectedArtifacts":[]}] }`. At least one required check must be selected. Use `verify register` for project-specific independent checks. Run `pipeline run WORK --confirm-isolated [--parallel N] [--auto-repair-scope PATHS.json]`. The pipeline requires a registered required check and attempts independent verification after role gates. It does not commit, push or send mail. `pipeline status WORK` exposes scheduler, verification, repair, approvals, delivery, and notification state separately.

## Isolation

CLI execution, including single-worker execution, now requires a reviewed external launcher. Set `isolationVerified: true`, `parallelLauncher` to an absolute executable outside the target project, and `parallelLauncherSha256` to its reviewed SHA-256. This is an attestation, not proof of isolation. Install `tools/isolation/docker-offline-launcher.mjs` outside the target project with owner-only writable configuration `<launcher>.json` containing `{"image":"trusted/image@sha256:<64 hex>"}`. Use a prebuilt, reviewed, locally present Linux image; Docker daemon is a trusted operator dependency. The launcher uses offline containers, non-root UID, no added capabilities, no-new-privileges, read-only root, resource limits and only a worker checkout mount. Cloud AI clients require a separately reviewed provider-enabled launcher with restricted network/credential access; this offline launcher cannot do that. Container termination must be reconciled if uncertain. Docker/OS boundary behavior and provider credentials are untested. No production access.

## Release and installer

`release plan WORK` reports local evidence, exact remote HEAD and latest observed CI results; it does not attest to live client or regression testing. `release prepare WORK --tag vX.Y.Z`, `release request INTENT`, fresh approval, and `release execute INTENT --approval ID` implement a local signed tag with configured signing key and signature verification. Remote signed-tag publication is implemented with a separate approval: configure `releaseRequiredChecks` as a nonempty list of `{ "appId": 123, "name": "exact check name" }` using the reviewed real CI check identities, refresh CI before preparing/signing, and keep that evidence snapshot unchanged until publication. After the local signed-tag operation succeeds, enable `githubShipping` and run `release prepare-publish SIGNED-INTENT`, `release request PUBLICATION-INTENT`, approve that separate request, and `release execute PUBLICATION-INTENT --approval ID`. The controller refuses existing remote tags, checks the exact recorded tag object/signature and main HEAD, and confirms the remote object after a no-force push. If evidence changes, publication blocks for operator review; no automatic retag or overwrite. GitHub Release objects and package-registry publishing remain outside this implementation. Do not tag a release until independent regression and live-client evidence is reviewed. Installer now journals exact managed-file backups and rolls back ordinary failures; `install-recover --confirmed-reviewed` can restore after interruption without overwriting conflicting user file content. Crash durability, rollback, migrations and custom role manifests still require further work/validation; no full transactional filesystem guarantee.

## Remaining before release

Actual regression, fixture and three-client integration matrix; provider-enabled isolation and policy enforcement; independent CI observation, actual GitHub/email smoke tests with permission; provider billing evidence; remote tag publication and signing environment validation; native custom agent installation, client-side delegation enforcement, live cancellation/lease management and versioned migration recovery. See `custom-role-recovery-preview.md` for the read-only specialization and quiescent cancellation preview. No full completion percentage is asserted.
