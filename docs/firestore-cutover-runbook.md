# FinovaX Firestore Cutover Runbook

## Purpose and safety boundary

This runbook is for a future, owner-approved migration from the Render instance's JSON autopilot store to Firestore. It is not permission to execute the migration.

**Do not merge or change production environment variables until every preflight gate below is satisfied.** Render auto-deploys commits merged to main; production startup now deliberately fails closed unless FINOVAX_AUTOPILOT_STORAGE=firestore is configured. A merge without coordinated configuration can take the live service offline.

The cutover must not scan feeds, generate drafts, publish articles, or enable the schedule. Keep automation paused and mode set to Approval.

## Preflight gates (all required)

- [ ] Confirm the exact Render service and current healthy deployment.
- [ ] Confirm Firebase project ID and Firestore database are the intended production project/database.
- [ ] Confirm the existing Render service account can read and write the intended Firestore collections. Never print or paste credential values into logs, chat, or this runbook.
- [ ] Read the owner settings document and verify automationEnabled=false and mode=Approval.
- [ ] Confirm the legacy JSON file exists at the configured FINOVAX_AUTOPILOT_STORE_PATH (or the repository default path) on the actual running instance. Do not infer its existence from a prior deployment or local checkout.
- [ ] Create and verify a recoverable, access-controlled backup of the legacy JSON file. Record its checksum, byte size, timestamp, and secure backup location without recording its contents.
- [ ] Verify the Firestore free-tier usage and expected migration/read/write volume. Do not enable billing or upgrade a plan.
- [ ] Confirm no concurrent production deploy, scheduled job, or owner mutation will overlap the cutover.
- [ ] Obtain explicit owner approval for the specific production configuration change, migration, and deployment.

If the legacy JSON file or a recoverable backup cannot be verified, stop. Do not set the migration flag and do not guess at a source snapshot.

## Deployment coordination

1. Keep PR #7 unmerged until preflight is complete.
2. Agree on a maintenance window and pause owner mutations; the scheduler must remain paused.
3. Coordinate the Render environment change and deployment so the new production process starts with Firestore mode explicitly configured. Never deploy the new code without the storage mode variable.
4. Set FINOVAX_AUTOPILOT_STORAGE=firestore. Set FINOVAX_AUTOPILOT_MIGRATE_JSON=true only for the one-time migration after the exact source file and backup have been verified and explicit approval is recorded.
5. Do not leave the migration flag enabled for subsequent restarts. Remove it after a successful, verified migration.
6. Watch startup and application logs for successful hydration. Do not expose secrets or full private article contents in logs.

## Post-cutover verification

- [ ] Confirm the service is healthy and owner authentication still works.
- [ ] Confirm the settings remain paused and in Approval mode.
- [ ] Compare owner-scoped record counts by domain (sources, queue, drafts, logs, quotas, leases, sessions/security events, settings, metadata) against the preflight inventory.
- [ ] Verify representative records and timestamps without exposing private draft bodies.
- [ ] Confirm a harmless owner setting change persists and survives a controlled restart, only after separate approval for that production test.
- [ ] Confirm no feed scan, AI generation, publish action, or schedule activation occurred.
- [ ] Retain the verified backup until the owner explicitly accepts the cutover and the retention period ends.

## Runtime durable-write failure behavior

- The process latches Firestore persistence as failed after the first rejected complete-state snapshot.
- Every subsequent complete-state snapshot is rejected without attempting another Firestore write. This prevents a later request from persisting mutations left behind in shared in-memory objects by the failed request.
- The service must be restarted to recover; startup rehydrates from Firestore and clears the in-process latch only after a fresh initialization attempt. Do not clear the latch from a request handler or automatically retry a possibly contaminated in-memory snapshot.
- This is an intentional fail-closed availability tradeoff. A restart must be coordinated with the owner and should occur only after Firestore availability is restored.
- The emulator regression test forces an oversized-document write failure, then verifies a later valid snapshot is rejected and its record is absent from Firestore.

## Snapshot atomicity limitation

- A complete-state snapshot reconciles multiple Firestore collections using separate batches and parallel collection operations. Firestore does not make those cross-collection batches one atomic transaction.
- If one collection write fails after another collection's batch has committed, the failed snapshot may leave a partially updated durable state. The process-level failure latch prevents later snapshots in that process from compounding the state, but it cannot roll back writes that already committed.
- The current emulator regression verifies that a failed snapshot blocks later writes; it does **not** prove cross-collection rollback or all-or-nothing snapshot semantics.
- Treat this as a known pre-cutover consistency risk. Before relying on atomic whole-store snapshots, design and test a versioned snapshot/manifest or equivalent commit-pointer architecture, including safe hydration and cleanup/retention. Do not attempt a naive single Firestore batch: record counts can exceed Firestore's 500-write limit.
- Until that architecture is implemented and validated, preserve the verified backup, keep automation paused, and do not describe the store as transactionally atomic.

## Rollback

- Do not switch production back to JSON merely by changing an environment variable: Render's filesystem may be ephemeral and the JSON snapshot may be stale.
- If Firestore startup or hydration fails, keep automation paused and diagnose the failure. Preserve Firestore documents; do not clear collections or replay a stale snapshot.
- Restore service only through an owner-approved recovery plan using the verified backup and a deliberate deployment. Never perform an automatic destructive rollback.

## Current readiness

The latest PR validation passed the Firestore Emulator integration tests (including the write-failure latch probe), TypeScript validation, production build, autopilot regression tests, owner API regression tests, and topic relevance/freshness tests (CI run #91). Production Firestore settings, the legacy JSON file on the live instance, a recoverable backup, and the coordinated Render environment change have **not** been verified. The cutover is therefore **not ready**.
