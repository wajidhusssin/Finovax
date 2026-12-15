# Server-side Firebase Admin setup for FinovaX

This document describes prerequisites for the future collection-based Autopilot Firestore integration. The current application still uses its legacy local JSON store.

## Required server environment

Configure these only in the hosting provider's server environment:

- `FIREBASE_PROJECT_ID`: exact Firebase project ID.
- `FINOVAX_OWNER_UID`: the single authorized owner Firebase Authentication UID.
- `FIREBASE_DATABASE_ID`: optional named Firestore database ID; omit for the default database.
- Google Application Default Credentials (ADC), provided by the hosting service identity or a securely mounted credential file.

Never commit service-account JSON, private keys, or Admin credentials to GitHub. Never expose them through browser-facing `VITE_*` variables. The service identity must have only the Firestore permissions needed by this application.

The Admin SDK bypasses Firestore Security Rules. The server must therefore enforce owner authorization. Do not loosen client Firestore rules as a workaround.

## Planned collection layout

- `autopilotOwners/{ownerUid}`: settings, schema version, revision, scheduler lease and timestamps.
- `sources/{sourceId}`
- `researchQueue/{itemId}`
- `drafts/{draftId}`
- `logs/{logId}`
- `knownExternalArticles/{slug}`

The subcollections are nested under the owner document. Public readers must query only published draft records. Owner-only data must never be returned by public handlers.

## Current status — do not migrate or deploy

The collection-based repository has been added as groundwork, but the API routes, scheduler, public article handlers and sitemap still use the legacy synchronous store. The scheduler lease is implemented as a repository primitive but is not yet wired into the scheduler. Automated Firestore emulator tests and end-to-end integration are not complete.

The migration command is deliberately disabled. Do not configure production to use the new repository, run a migration, change Firestore rules, merge this branch, or deploy it yet.

## Remaining rollout gates

1. Convert all private API routes to awaited repository operations.
2. Persist each changed record independently; never save a stale whole-store snapshot.
3. Wire distributed scheduler lease acquisition, renewal/recovery and release around scheduled work.
4. Convert public article lookup and sitemap generation to published-only queries.
5. Add emulator tests for owner isolation, pagination, concurrency, lease expiry, publishing transitions and migration safety.
6. Verify the intended Firebase project/database and server credentials in a preview environment.
7. Run typecheck, build and integration tests before reviewing a pull request.
