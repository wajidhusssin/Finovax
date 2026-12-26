# FinovaX Autopilot Durable Storage — Implementation Plan

## Status

This change is an implementation-readiness checkpoint, not a storage migration. It deliberately does not change runtime behavior, read or write Firestore, migrate production records, or alter the scheduler.

## Current architecture findings

- The runtime store in `server/autopilot/store.ts` is synchronously loaded into a process-local cache and persisted to `server-data/autopilot-store.json`.
- That JSON file is not durable on an ephemeral Render instance. A restart or replacement instance can lose changes made after the last external backup.
- `server/autopilot/firestoreStore.ts` already initializes Firebase Admin only when an explicit service-account credential is present.
- Firestore collections already exist for sources, settings, research queue, activity logs, scheduler locks, weekly quotas, and article records.
- Existing Firestore helpers include create-only hydration for missing sources/settings/articles and read-only connectivity checks. Existing article publishing uses Firestore transactions.
- The synchronous `loadAutopilotStore()` / `saveAutopilotStore()` API is used throughout the scheduler and owner routes. Replacing it with asynchronous persistence is a cross-cutting change; a partial swap risks stale reads, lost updates, or out-of-order writes.

## Required implementation design

1. Introduce an asynchronous repository boundary for the full owner store. All reads must complete hydration before the owner API and scheduler are started.
2. Persist each domain to its existing Firestore collection (sources, settings, research queue, drafts/content articles, logs, quotas, scheduler locks, and paused offer IDs). Use stable document IDs and bounded batches below Firestore's write limit.
3. Serialize writes per owner and domain, await commits at mutation boundaries, and surface storage errors. Do not silently fall back to ephemeral JSON when Firestore is configured but unavailable.
4. Preserve existing Firestore documents. Migration must be create-only for missing records; existing records win unless the owner explicitly chooses a conflict resolution. Never bulk overwrite production collections.
5. Keep the current JSON store as an explicit local-development/test adapter only. Production must fail closed or enter read-only degraded mode if durable storage is unavailable; it must not claim a successful save.
6. Keep authentication and owner allowlist checks unchanged. Do not broaden Firestore rules or expose owner collections to public clients.
7. Keep autopilot paused and Approval mode as defaults. Storage migration must never start a scan, generate drafts, publish content, or enable the schedule.

## Required tests before merge

- Repository round-trip tests for every persisted domain using Firestore Emulator.
- Restart/re-hydration test proving queue, drafts, sources, settings, logs, quotas, and locks survive process recreation.
- Create-only migration test proving pre-existing documents are unchanged.
- Concurrent mutation test proving writes are serialized and no queue/draft entries are lost.
- Firestore unavailable / permission denied tests proving errors are surfaced and no false success is returned.
- Owner authentication and public-route isolation regressions.
- Existing typecheck, build, autopilot, relevance, and owner API tests.
- Production JSON store checksum before/after all tests, proving production data is untouched.

## Rollout gates

- Confirm Firestore database and Render service-account access are already configured, without exposing credentials.
- Verify Firestore plan and expected document/write volume remain within the user's free-tier requirement. Do not enable billing or upgrade plans.
- Merge only after all tests pass and the owner approves. Do not deploy or run any production migration as part of test execution.
