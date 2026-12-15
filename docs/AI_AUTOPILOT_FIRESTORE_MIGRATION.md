# AI Autopilot Firestore Storage Migration

## Status

Feature-branch groundwork only. The live application and `main` branch are unchanged. The collection repository is not yet connected to runtime routes or the scheduler. No migration or deployment is authorized by this implementation.

## Why the migration is required

The current Autopilot store is a local JSON file at `server-data/autopilot-store.json`. Its synchronous process cache is unsuitable for ephemeral hosting and multiple server instances. Saving the complete state as one Firestore document is also unsafe because Firestore documents have a 1 MiB limit and article bodies/log history grow over time.

## Target Firestore layout

All data is scoped to the configured owner UID:

- `autopilotOwners/{ownerUid}`: schema version, settings, revision, scheduler lease and timestamps.
- `autopilotOwners/{ownerUid}/sources/{sourceId}`
- `autopilotOwners/{ownerUid}/researchQueue/{itemId}`
- `autopilotOwners/{ownerUid}/drafts/{draftId}`
- `autopilotOwners/{ownerUid}/logs/{logId}`
- `autopilotOwners/{ownerUid}/knownExternalArticles/{slug}`

The server must derive the owner UID from `FINOVAX_OWNER_UID`; no request body, query parameter or route parameter may select another owner.

## Work completed on this branch

- Added the server-only `firebase-admin` dependency.
- Added `server/autopilot/collectionRepository.ts` with owner-scoped collection layout, bounded snapshot reads, per-record writes/deletes, settings transactions, published-only article queries, bounded log retention and a transaction-backed scheduler lease primitive.
- Kept the existing runtime store untouched so the running application does not change during this groundwork phase.
- Disabled the old single-document migration command to prevent accidental import into an oversized document.
- Updated Firebase setup guidance to state clearly that migration and deployment are not ready.

## Important limitations

The new repository is not yet integrated. Existing routes, scheduler, public article handlers and sitemap still use the local JSON store. The compatibility snapshot is intentionally bounded and must not be treated as a complete unbounded history. Scheduler lease acquisition is not yet wired into the scheduler, and lease renewal for long-running work remains to be implemented.

The previous `firestoreStore.ts` single-document adapter is prototype-only and must not be used. Its importer must not be invoked.

## Required next phases

1. Introduce an explicit async repository interface and refactor all owner routes to use targeted document operations.
2. Refactor scheduler workflows to persist progress in small durable steps, with lease renewal and safe release. Never hold a Firestore transaction open while fetching feeds or generating AI content.
3. Convert published article routes and sitemap to published-only Firestore queries.
4. Ensure public response payloads expose only approved published fields.
5. Add Firestore emulator tests for initialization, CRUD, bounded reads, concurrent updates, lease contention/expiry/recovery, publishing transitions and owner isolation.
6. Add a safe collection-wise migration that is dry-run by default, validates each record, uses bounded batches, and refuses to overwrite existing records.
7. Run typecheck, build and integration tests on the feature branch.

## Security and rollout

- Admin credentials must remain server-side and outside Git.
- Production must fail closed when project/credential configuration is missing.
- The demo-owner header must never authorize production requests.
- Admin SDK access bypasses Firestore rules; enforce owner access in server code.
- Do not change Firestore rules as a shortcut.
- Do not run migration, merge, or deploy until every integration gate passes and the owner reviews the preview.
