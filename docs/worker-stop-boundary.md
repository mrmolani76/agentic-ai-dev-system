# Worker stop boundary — development preview

Baseline: main `8254c4dc139c4ca84ca170a67ac8a9829a8c0c1c`.

`work request-stop WORK --confirm-drain REASON` records a cooperative stop. A batch with known worker exits and unchanged controller source now settles stop and integration ownership in one SQLite write transaction. If the stop was accepted first, output is quarantined; task claims, leases and locks are settled atomically, and no worker output is integrated or published. If integration owns the boundary first, stop is refused until integration finishes. Invalid result finalization retains the batch guard until it finishes. Uncertain exits, snapshot audit failures or identity mismatches retain recovery-required state rather than release claims or automatically retry. Retained workspaces remain available for review.

This is not force-kill or provider request cancellation. The operator must reconcile uncertain processes and external outcomes. Database replacement remains manual; restoring an old database may resurrect consumed approvals or duplicate external actions. Cursor transport, repeated command repair and recursive directory deletion remain open. No functional test was run in this pass.
