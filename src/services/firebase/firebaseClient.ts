import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import { Auth, getAuth } from 'firebase/auth';
import { Firestore, doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { resolveFirebaseWebConfig } from './firebaseConfig';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export interface FirebaseInstances {
  app: FirebaseApp;
  db: Firestore;
  auth: Auth;
}

let cachedInstances: FirebaseInstances | null = null;
let connectionCheckPromise: Promise<{ ok: boolean; error?: string }> | null = null;

/**
 * Initializes Firebase client SDK instances only when valid web config is present.
 * Returns null without throwing when Firebase is unconfigured so Demo Mode stays active.
 */
export function getFirebaseInstances(): FirebaseInstances | null {
  if (cachedInstances) return cachedInstances;

  const config = resolveFirebaseWebConfig();
  if (!config) return null;

  const existingApps = getApps();
  const app =
    existingApps.length > 0
      ? existingApps[0]
      : initializeApp({
          apiKey: config.apiKey,
          authDomain: config.authDomain,
          projectId: config.projectId,
          storageBucket: config.storageBucket,
          messagingSenderId: config.messagingSenderId,
          appId: config.appId,
        });

  const db = config.firestoreDatabaseId
    ? getFirestore(app, config.firestoreDatabaseId)
    : getFirestore(app);

  const auth = getAuth(app);

  cachedInstances = { app, db, auth };
  return cachedInstances;
}

/**
 * Structured Firestore error handler matching firebase-integration-rpc guidelines.
 * Surfaces operation type, path, and authenticated user context without leaking secrets.
 */
export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = cachedInstances?.auth.currentUser ?? null;

  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
  };

  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Converts structured FirestoreErrorInfo JSON or Firebase exceptions into clear,
 * user-friendly messages without exposing internal credentials.
 */
export function formatFirestoreUserError(error: unknown): string {
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');

  let innerError = rawMessage;
  let operationPath: string | null = null;

  try {
    const parsed = JSON.parse(rawMessage) as Partial<FirestoreErrorInfo>;
    if (typeof parsed.error === 'string') {
      innerError = parsed.error;
    }
    if (typeof parsed.path === 'string') {
      operationPath = parsed.path;
    }
  } catch {
    // Message is already plain text
  }

  const lower = innerError.toLowerCase();

  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return operationPath
      ? `Database access denied for "${operationPath}". Confirm your owner email is verified, your admins/{uid} document exists in Firestore, and your security rules match.`
      : 'Database access denied by Firestore security rules. Confirm your owner email is verified and your admins/{uid} document exists.';
  }

  if (lower.includes('unauthenticated')) {
    return 'Your Firebase owner session has expired. Please sign in again with your owner email and password.';
  }

  if (lower.includes('failed-precondition')) {
    return 'Firestore query could not run because a database precondition or index is not ready.';
  }

  if (lower.includes('unavailable') || lower.includes('client is offline')) {
    return 'Unable to reach Firestore right now. Check your internet connection and Firebase configuration.';
  }

  if (lower.includes('not-found')) {
    return 'The requested Firestore document or database instance was not found.';
  }

  return innerError || 'A Firestore database error occurred.';
}

/**
 * Runs a server connectivity and owner allowlist check against admins/{uid} when Firebase is configured.
 * Requires a currently authenticated Firebase user and never creates test collections or fakes connectivity.
 */
export async function testFirestoreConnection(): Promise<{ ok: boolean; error?: string }> {
  const instances = getFirebaseInstances();
  if (!instances) {
    return { ok: false, error: 'Firebase credentials are not configured.' };
  }

  const currentUser = instances.auth.currentUser;
  if (!currentUser) {
    return {
      ok: false,
      error:
        'No authenticated Firebase user is currently signed in. Please sign in with your owner account before checking Firestore status.',
    };
  }

  if (connectionCheckPromise) {
    return connectionCheckPromise;
  }

  connectionCheckPromise = (async () => {
    try {
      const adminDocSnap = await getDocFromServer(doc(instances.db, 'admins', currentUser.uid));
      if (!adminDocSnap.exists()) {
        return {
          ok: false,
          error: `Connected to Firestore, but the owner allowlist document at admins/${currentUser.uid} does not exist yet.`,
        };
      }
      return { ok: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('the client is offline')) {
        console.error('Please check your Firebase configuration (client is offline).');
      }
      return { ok: false, error: formatFirestoreUserError(error) };
    } finally {
      connectionCheckPromise = null;
    }
  })();

  return connectionCheckPromise;
}
