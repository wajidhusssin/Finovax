import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { AUTHORIZED_OWNER_UID } from './backendValidator.ts';
import { FIRESTORE_AI_COLLECTIONS } from './firestoreStore.ts';
import type {
  AutopilotExecutionLog,
  AutopilotSettings,
  AutopilotSource,
  ResearchQueueItem,
} from './types.ts';

/**
 * Owner-scoped, non-destructive persistence primitives.
 *
 * These helpers intentionally upsert stable document IDs and never delete documents.
 * Callers must await them at a mutation boundary. They accept an explicit Firestore
 * instance so emulator tests never need production credentials.
 */
type PersistableRecord = { id: string };

const DOMAIN_COLLECTIONS = {
  sources: FIRESTORE_AI_COLLECTIONS.aiContentSources,
  researchQueue: FIRESTORE_AI_COLLECTIONS.aiResearchQueue,
  logs: FIRESTORE_AI_COLLECTIONS.aiActivityLogs,
} as const;

async function upsertOwnerRecords<T extends PersistableRecord>(
  db: Firestore,
  collectionName: string,
  records: readonly T[]
): Promise<number> {
  let written = 0;
  // Stay comfortably below Firestore's 500-write batch ceiling.
  for (let offset = 0; offset < records.length; offset += 400) {
    const batch = db.batch();
    const chunk = records.slice(offset, offset + 400);
    for (const record of chunk) {
      if (!record.id || record.id.includes('/')) {
        throw new Error('A persisted record has an invalid document ID.');
      }
      batch.set(
        db.collection(collectionName).doc(record.id),
        {
          ...record,
          ownerId: AUTHORIZED_OWNER_UID,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }
    await batch.commit();
    written += chunk.length;
  }
  return written;
}

async function readOwnerRecords<T>(
  db: Firestore,
  collectionName: string
): Promise<T[]> {
  const snapshot = await db
    .collection(collectionName)
    .where('ownerId', '==', AUTHORIZED_OWNER_UID)
    .get();
  return snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id }) as T);
}

export async function saveSourcesToFirestore(
  db: Firestore,
  records: readonly AutopilotSource[]
): Promise<number> {
  return upsertOwnerRecords(db, DOMAIN_COLLECTIONS.sources, records);
}

export async function loadSourcesFromFirestore(db: Firestore): Promise<AutopilotSource[]> {
  return readOwnerRecords<AutopilotSource>(db, DOMAIN_COLLECTIONS.sources);
}

export async function saveResearchQueueToFirestore(
  db: Firestore,
  records: readonly ResearchQueueItem[]
): Promise<number> {
  return upsertOwnerRecords(db, DOMAIN_COLLECTIONS.researchQueue, records);
}

export async function loadResearchQueueFromFirestore(db: Firestore): Promise<ResearchQueueItem[]> {
  return readOwnerRecords<ResearchQueueItem>(db, DOMAIN_COLLECTIONS.researchQueue);
}

export async function saveExecutionLogsToFirestore(
  db: Firestore,
  records: readonly AutopilotExecutionLog[]
): Promise<number> {
  return upsertOwnerRecords(db, DOMAIN_COLLECTIONS.logs, records);
}

export async function loadExecutionLogsFromFirestore(db: Firestore): Promise<AutopilotExecutionLog[]> {
  return readOwnerRecords<AutopilotExecutionLog>(db, DOMAIN_COLLECTIONS.logs);
}

export async function saveSettingsToFirestore(
  db: Firestore,
  settings: AutopilotSettings
): Promise<void> {
  await db.collection(FIRESTORE_AI_COLLECTIONS.aiContentSettings).doc('autopilot-config').set(
    {
      ownerId: AUTHORIZED_OWNER_UID,
      ...settings,
      automationEnabled: false,
      mode: 'Approval',
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
}

export async function loadSettingsFromFirestore(
  db: Firestore
): Promise<AutopilotSettings | null> {
  const snapshot = await db
    .collection(FIRESTORE_AI_COLLECTIONS.aiContentSettings)
    .doc('autopilot-config')
    .get();
  if (!snapshot.exists || snapshot.data()?.ownerId !== AUTHORIZED_OWNER_UID) return null;
  const { ownerId: _ownerId, updatedAt: _updatedAt, ...settings } = snapshot.data()!;
  return settings as AutopilotSettings;
}

/**
 * Upsert a single owner article record without touching its public projection.
 * Publishing remains exclusively handled by the existing atomic publish transaction.
 */
export async function saveDraftRecordToFirestore(
  db: Firestore,
  id: string,
  record: Record<string, unknown>
): Promise<void> {
  if (!id || id.includes('/')) throw new Error('A persisted draft has an invalid document ID.');
  await db.collection(FIRESTORE_AI_COLLECTIONS.contentArticles).doc(id).set(
    {
      ...record,
      ownerId: AUTHORIZED_OWNER_UID,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
}
