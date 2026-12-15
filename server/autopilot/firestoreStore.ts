import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import type { AutopilotStoreState } from './types.ts';

const COLLECTION = 'autopilotStores';
const DOCUMENT_VERSION = 1;

export interface StoredAutopilotDocument {
  state: AutopilotStoreState;
  revision: number;
  updatedAt: string;
}

function getOwnerUid(ownerUid?: string): string {
  const configuredUid = process.env.FINOVAX_OWNER_UID?.trim();
  const uid = ownerUid?.trim() || configuredUid;
  if (!uid || (configuredUid && uid !== configuredUid)) {
    throw new Error('A valid configured FINOVAX_OWNER_UID is required for Autopilot Firestore access.');
  }
  return uid;
}

function getAdminDatabase() {
  const projectId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  ).trim();

  if (!projectId || /^(MY_|YOUR_|REPLACE_|demo-|placeholder)/i.test(projectId)) {
    throw new Error('FIREBASE_PROJECT_ID (or GOOGLE_CLOUD_PROJECT) must be configured for server-side Firestore.');
  }

  const app = getApps()[0] ?? initializeApp({
    credential: applicationDefault(),
    projectId,
  });
  const databaseId = (
    process.env.FIREBASE_DATABASE_ID ||
    process.env.VITE_FIREBASE_DATABASE_ID ||
    ''
  ).trim();

  return databaseId ? getFirestore(app, databaseId) : getFirestore(app);
}

function validateState(value: unknown): value is AutopilotStoreState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Partial<AutopilotStoreState>;
  return (
    state.version === DOCUMENT_VERSION &&
    Array.isArray(state.sources) &&
    Array.isArray(state.researchQueue) &&
    Array.isArray(state.drafts) &&
    !!state.settings &&
    typeof state.settings === 'object' &&
    Array.isArray(state.logs) &&
    Array.isArray(state.knownExternalArticles)
  );
}

/** Returns null when no cloud state exists yet. Never silently creates or falls back to a local file. */
export async function readFirestoreAutopilotStore(
  ownerUid?: string
): Promise<StoredAutopilotDocument | null> {
  const uid = getOwnerUid(ownerUid);
  const snapshot = await getAdminDatabase().collection(COLLECTION).doc(uid).get();
  if (!snapshot.exists) return null;

  const data = snapshot.data() as Record<string, unknown>;
  if (!validateState(data.state)) {
    throw new Error('The stored Autopilot Firestore document is invalid or uses an unsupported schema version.');
  }

  return {
    state: data.state,
    revision: typeof data.revision === 'number' ? data.revision : 0,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
  };
}

/**
 * Transactional mutation. Firestore retries the transaction if another writer
 * changes the document concurrently, preventing stale whole-store overwrites.
 */
export async function updateFirestoreAutopilotStore(
  updater: (current: AutopilotStoreState) => AutopilotStoreState,
  ownerUid?: string
): Promise<StoredAutopilotDocument> {
  const uid = getOwnerUid(ownerUid);
  const ref = getAdminDatabase().collection(COLLECTION).doc(uid);

  return getAdminDatabase().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) {
      throw new Error('Autopilot Firestore store has not been initialized. Run the owner-controlled migration first.');
    }

    const data = snapshot.data() as Record<string, unknown>;
    if (!validateState(data.state)) {
      throw new Error('The stored Autopilot Firestore document is invalid or uses an unsupported schema version.');
    }

    const nextState = updater(data.state);
    if (!validateState(nextState)) {
      throw new Error('The requested Autopilot update produced an invalid store state.');
    }

    const revision = (typeof data.revision === 'number' ? data.revision : 0) + 1;
    const updatedAt = new Date().toISOString();
    transaction.set(ref, {
      state: nextState,
      revision,
      updatedAt,
      schemaVersion: DOCUMENT_VERSION,
    });

    return { state: nextState, revision, updatedAt };
  });
}

/**
 * One-time import. Existing cloud data is never overwritten. Re-running the
 * migration after a successful import is safe and returns already-imported.
 */
export async function importAutopilotStoreIfEmpty(
  state: AutopilotStoreState,
  ownerUid?: string,
  dryRun = true
): Promise<{ status: 'dry-run' | 'imported' | 'already-imported'; counts: Record<string, number> }> {
  const uid = getOwnerUid(ownerUid);
  if (!validateState(state)) {
    throw new Error('The supplied legacy Autopilot state is invalid or uses an unsupported schema version.');
  }

  const counts = {
    sources: state.sources.length,
    researchQueue: state.researchQueue.length,
    drafts: state.drafts.length,
    logs: state.logs.length,
    knownExternalArticles: state.knownExternalArticles.length,
  };

  if (dryRun) return { status: 'dry-run', counts };

  const ref = getAdminDatabase().collection(COLLECTION).doc(uid);
  return getAdminDatabase().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.exists) return { status: 'already-imported' as const, counts };

    transaction.create(ref, {
      state,
      revision: 1,
      updatedAt: new Date().toISOString(),
      schemaVersion: DOCUMENT_VERSION,
      createdAt: FieldValue.serverTimestamp(),
    });
    return { status: 'imported' as const, counts };
  });
}
