# Release readiness

**Verdict:** development preview, not release-ready.

| Gate | Status |
|---|---|
| Phases 01–13 | Runtime code present; verification and approval binding implemented in preview |
| Unified pipeline / delivery / email / profiles | Implementation present; not run |
| External isolation | Offline reference launcher; cloud-client isolation not attested |
| Installer rollback | Journal/rollback code present; not tested |
| Signed release | Local signed tag and separately approved remote tag publication implemented; not run |
| Custom specializations / scheduler allowlist / quiescent cancellation | Implementation present; not run; native custom agents and live cancellation remain open |
| Automated regression suite | Not run |
| Live client/provider matrix | Not run |
| Live delivery / email | Not run; defaults remain disabled/mock |

See `remaining-development-pass.md` for current implementation and limitations. Never equate scheduler status or the existence of code with release readiness.
