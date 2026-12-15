# Server-side Firebase Admin setup for FinovaX

This setup is required before enabling the Autopilot Firestore adapter or running its migration.

## Required environment

Configure these values in the hosting provider's server environment (not in Vite/browser variables):

- `FIREBASE_PROJECT_ID`: the exact Firebase project ID used by the application.
- `FINOVAX_OWNER_UID`: the Firebase Authentication UID authorized to own this Autopilot store.

The adapter uses Google Application Default Credentials (ADC). On Google Cloud, use the hosting service's attached service identity and grant only the Firestore permissions needed by this application. On other hosting platforms, configure ADC using the provider's secure secret/file mechanism and set `GOOGLE_APPLICATION_CREDENTIALS` to the mounted secret file path. Never commit the credential JSON or paste private keys into source code, GitHub, or client-side `VITE_*` variables.

The service identity needs access to the intended Firestore database. Admin SDK operations bypass Firestore Security Rules, so server-side owner checks are mandatory. Do not broaden client Firestore rules to make this work.

## Migration command

Run the command from a deployment/build environment where the legacy `server-data/autopilot-store.json` file is available:

```bash
npm run migrate:autopilot
```

This is a dry run by default. It validates the legacy state and reports the record counts without changing Firestore.

After reviewing the output, perform the one-time import:

```bash
npm run migrate:autopilot -- --apply
```

The import is transactionally create-only. If the target owner document already exists, the command reports `already-imported` and does not overwrite it. Preserve a secure backup of the legacy JSON file until the cloud data has been verified.

## Current integration status

The Admin SDK adapter and migration command are groundwork only. Existing Autopilot API routes and scheduler still use the legacy synchronous file store. Do not enable or rely on the new cloud store until those callers have been converted to awaited Firestore operations, tests pass, and a preview deployment has been verified.


## Important: integration is not ready yet

The current Firestore adapter and migration script are prototypes using a single owner document. They are not approved for production use because the complete Autopilot state can exceed Firestore's 1 MiB document limit. The production implementation is being redesigned to use owner-scoped subcollections with scheduler leases and bounded reads/writes.

Do not run `npm run migrate:autopilot -- --apply`, do not configure production to use this prototype, and do not deploy it until the collection-based repository and integration tests replace this prototype.
