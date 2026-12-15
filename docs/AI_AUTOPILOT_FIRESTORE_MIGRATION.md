# AI Autopilot Firestore Storage Migration

## Status

Planning checkpoint only. This branch does not change runtime behavior, Firestore rules, or production deployment.

## Why this migration is required

The current Autopilot store is a single JSON file at `server-data/autopilot-store.json`. `loadAutopilotStore()` and `saveAutopilotStore()` are synchronous, cache the complete state in process memory, and swallow persistence errors after logging them. The scheduler and API routes call these functions throughout their workflows. This is not durable on ephemeral/read-only hosting and can lose updates across restarts or multiple server instances.

## Proposed target

Use the existing Firebase project and a server-only Firebase Admin SDK adapter. The Admin SDK must be initialized only from server environment credentials; no service-account JSON, private key, or Admin SDK credential may be committed to GitHub or exposed to the browser.

Use a single owner-scoped document initially to preserve the existing state model and minimize behavioral changes:

- Collection: `autopilotStores`
- Document ID: the configured owner Firebase UID
- Document fields: `version`, `sources`, `researchQueue`, `drafts`, `settings`, `logs`, `knownExternalArticles`, `updatedAt`

This avoids an unnecessary data-model rewrite in the first migration. If document-size limits become a concern, split high-volume logs and drafts into subcollections in a separately tested change.

## Required implementation changes

1. Add and configure the Firebase Admin SDK as a server-only dependency.
2. Resolve Firebase project ID and credentials from hosting environment variables. Fail closed in production when Admin credentials or project configuration are missing. Never silently fall back to a local file in production.
3. Create an asynchronous repository interface for loading and saving Autopilot state. Keep a local JSON adapter only for explicitly selected development mode.
4. Refactor every caller in `server/autopilot/routes.ts`, `server/autopilot/scheduler.ts`, and `server.ts` to await repository operations. Public article endpoints, article-by-slug pages, and sitemap generation must read the same durable store.
5. Serialize writes within a process and use Firestore transactions or revision checks to prevent stale whole-document writes from overwriting newer state. Re-read before each mutation; do not rely on a long-lived mutable in-memory object as the source of truth.
6. Add a one-time, owner-authenticated migration command that imports the existing JSON store into Firestore only when the target document is empty. It must support dry-run, validate the payload, report counts, and never overwrite existing cloud data by default.
7. Add tests for empty-store initialization, round-trip persistence, concurrent updates, failed writes, owner scoping, migration dry-run, migration idempotency, and published-article reads.
8. Update deployment documentation with the exact server environment variable names and secure secret setup steps. Do not add credentials to repository files.

## Security considerations

- Existing owner API authentication remains mandatory for all private Autopilot routes.
- The Admin SDK bypasses Firestore Security Rules. Therefore the server must enforce the configured owner UID on every read/write and must never accept an owner ID supplied by the request body or query string.
- Public endpoints may expose only published article fields. Drafts, sources, queue items, settings, execution logs, and credentials must remain private.
- Production must not accept the demo-owner header or silently enter local/demo storage mode.
- Firestore rules must not be loosened as a shortcut for server access.

## Rollout sequence

1. Implement adapter and tests on this feature branch.
2. Configure server-side Firebase Admin credentials in the hosting dashboard (never in Git).
3. Deploy to a preview/staging environment.
4. Run dry-run migration and inspect counts.
5. Import once, verify dashboard/API/public article reads, and verify persistence across a restart.
6. Only then consider production deployment and removal of production file-store fallback.

## Current blockers to resolve during implementation

- The repository currently depends on the browser Firebase SDK but does not list `firebase-admin`.
- The current store API is synchronous; routes, scheduler, public article handlers, and sitemap code must be refactored together to avoid mixed persistence paths.
- No server-side Admin SDK credential provisioning is represented in the repository. Hosting secrets must be configured outside GitHub.
- The current Firestore collection/rules model does not yet include an Autopilot store document. Any rule change must be separately reviewed; Admin SDK access itself is controlled by server authorization, not client rules.


## Implementation checkpoint (feature branch)

- Added `server/autopilot/firestoreStore.ts`: server-only Firebase Admin initialization via Application Default Credentials, owner-scoped document access, schema validation, transaction-based updates, and create-only import.
- Added `scripts/migrate-autopilot-store.ts`: dry-run by default; `--apply` is explicit; refuses to run without `FINOVAX_OWNER_UID`; never overwrites an existing cloud document.
- Added `firebase-admin` and the `migrate:autopilot` npm script.
- Added `docs/FIREBASE_ADMIN_SETUP.md` with hosting secret guidance.

**Not yet integrated:** API routes, scheduler, public article handlers, sitemap, and server startup still use the synchronous JSON store. Do not deploy or run the migration yet. The next implementation phase must convert these call sites to asynchronous repository operations and add automated tests before preview deployment.
