# Phase 19 — guarded release publication preview

Implementation only, untested. Existing local signed-tag and separately approved remote-tag publication remain prerequisites. This controller is deliberately separate from the development pipeline and cannot publish automatically. Review regression, live client and security evidence before approving any release. No release object, package or credentials were used during development.

## Read-only plan and GitHub Release

From the exclusive target project checkout, use the updated CLI (the standalone `tools/release/publication.mjs` entry point is also provided):

```
ai-agents release publication plan PUBLISHED-TAG-INTENT
ai-agents release publication prepare-release PUBLISHED-TAG-INTENT --title 'Reviewed release' --notes /path/to/reviewed-notes.md
ai-agents release publication request INTENT
ai-agents approval decide APPROVAL --approve
ai-agents release publication execute INTENT --approval APPROVAL
```

Both `githubShipping: true` and `releaseObjectShipping: true` are required for preparation/request/execution. Set `AID_GITHUB_RELEASE_TOKEN` in the trusted operator environment (a repository-scoped credential with necessary Contents write permission). The credential is not stored in SQLite or sent to the worker. The exact signed tag, HEAD, release evidence, CI snapshot, repository, title, notes and prerelease status are bound to the one-time approval. No edits to an existing release, no asset upload, no release deletion. An existing release blocks creation. After creation, the controller checks the returned release ID and contents with a separate read. The GitHub API and trusted credentials must be validated in Phase 21.

## npm package publication (disabled for the current private package)

`package.json` currently says `"private": true`; this phase intentionally does not change it. Until a later separately reviewed commit explicitly sets `private:false` and the signed tag matches that package version, the command refuses publication. Also require `githubShipping: true`, `packageShipping: true`, an absolute reviewed external `releaseNpmPath` (realpath of the npm executable) and its SHA-256 in `releaseNpmSha256`. The npm installation and Node runtime must be trusted. Do not enable this until permission to publish the specific package publicly is granted. `AID_NPM_PUBLISH_TOKEN` belongs only in the trusted operator environment. Registry authentication/2FA/trusted publisher compatibility remains to be validated.

Supply an independently reviewed operator-owned `.tgz` outside the target project, produced without lifecycle scripts from the exact signed commit. Only bounded regular files with Git blob-identical content are supported; links, long-path PAX records, generated/untracked files, workspace packages and `publishConfig` overrides are refused. Review package completeness and license/secret exposure separately; content identity does not imply that the selected subset is complete or safe to publish.

```
ai-agents release publication prepare-package PUBLISHED-TAG-INTENT --artifact /reviewed/package.tgz
ai-agents release publication request INTENT
ai-agents approval decide APPROVAL --approve
ai-agents release publication execute INTENT --approval APPROVAL
```

The separate intent binds artifact SHA-256, SHA-512 registry integrity, file-list digest, exact name/version/tag, executable identity and release evidence. Public npm registry only, explicit public access, `next` for prerelease, `latest` otherwise. The staged exact bytes are submitted with scripts disabled from a private temporary directory. Registry response must confirm the same name, version and integrity. Existing versions are never overwritten. npm and GitHub are not atomic with each other; each operation independently consumes its own approval. Network failure, ambiguous authentication, timeout or failed post-write confirmation must be treated as uncertain. Inspect the remote outcome and retained controller guard; never automatically retry or unpublish. No live package publishing is claimed by this preview.

## Remaining

Live validation and functional regression, automated release asset upload/attestation, CI-triggered publication, and package public/private policy changes are outside this patch. The main development pipeline continues to perform no shipping.
