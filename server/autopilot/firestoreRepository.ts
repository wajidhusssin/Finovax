import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { AUTHORIZED_OWNER_UID } from './backendValidator.ts';
import { FIRESTORE_AI_COLLECTIONS } from './firestoreStore.ts';
import type {
  AutopilotExecutionLog,
  AutopilotSettings,
  AutopilotSource,
  ResearchQueueItem,
  AutopilotArticleDraft,
  SchedulerLockRecord,
  WeeklyQuotaRecord,
  AutopilotStoreState,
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
      const collectionKey = collectionName === DOMAIN_COLLECTIONS.sources ? 'sources'
        : collectionName === DOMAIN_COLLECTIONS.researchQueue ? 'researchQueue'
        : collectionName === DOMAIN_COLLECTIONS.logs ? 'logs' : null;
      if (collectionKey) {
        batch.delete(db.collection('aiAutopilotTombstones').doc(collectionKey + '__' + record.id));
      }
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
  return readOwnerDocuments<T>(db, collectionName);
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
  const batch = db.batch();
  batch.set(db.collection(FIRESTORE_AI_COLLECTIONS.aiAutopilotDrafts).doc(id), {
    ...record,
    ownerId: AUTHORIZED_OWNER_UID,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  batch.delete(db.collection('aiAutopilotTombstones').doc('drafts__' + id));
  await batch.commit();
}


/**
 * Firestore may return Timestamp objects for server-managed date fields while the
 * runtime types use ISO strings. Normalize recursively at the repository boundary.
 */
function normalizeFirestoreValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(normalizeFirestoreValue);
  if (value && typeof value === 'object') {
    const candidate = value as { toDate?: () => Date };
    if (typeof candidate.toDate === 'function') {
      const date = candidate.toDate();
      if (date instanceof Date && Number.isFinite(date.getTime())) return date.toISOString();
    }
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, nested]) => [
        key,
        normalizeFirestoreValue(nested),
      ])
    );
  }
  return value;
}

async function readOwnerDocuments<T>(
  db: Firestore,
  collectionName: string
): Promise<T[]> {
  const snapshot = await db
    .collection(collectionName)
    .where('ownerId', '==', AUTHORIZED_OWNER_UID)
    .get();
  return snapshot.docs.map((doc) =>
    normalizeFirestoreValue({ ...doc.data(), id: doc.id }) as T
  );
}

/** Load private owner drafts; public projections remain a separate collection. */
function mapLegacyContentArticleToDraft(raw: Record<string, unknown>, id: string): AutopilotArticleDraft {
  const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title : 'Untitled legacy article';
  const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString();
  const excerpt = typeof raw.excerpt === 'string' ? raw.excerpt : '';
  const qualityCheck = raw.qualityCheck && typeof raw.qualityCheck === 'object'
    ? raw.qualityCheck as AutopilotArticleDraft['qualityCheck']
    : {
        overallScore: Number(raw.qualityScore ?? 0),
        passed: Number(raw.qualityScore ?? 0) >= 85,
        riskLevel: 'low' as const,
        requiresOwnerApproval: true,
        summary: 'Imported from the existing private Firestore article record.',
        checks: [],
        warnings: [],
        blockingIssues: [],
      };
  const allowedStatuses = ['Draft', 'Awaiting Approval', 'Approved', 'Scheduled', 'Published', 'Rejected'];
  const status = allowedStatuses.includes(String(raw.status))
    ? raw.status as AutopilotArticleDraft['status'] : 'Draft';
  const modeCreated = ['Manual', 'Approval', 'Controlled Auto-Publish'].includes(String(raw.modeCreated))
    ? raw.modeCreated as AutopilotArticleDraft['modeCreated'] : 'Approval';

  return {
    id,
    sourceType: raw.sourceType === 'manual' ? 'manual' : 'ai',
    researchItemId: typeof raw.researchItemId === 'string' ? raw.researchItemId : null,
    firestoreArticleId: id,
    slug: typeof raw.slug === 'string' && raw.slug ? raw.slug : `finovax-legacy-${id}`,
    canonicalPath: typeof raw.canonicalPath === 'string' ? raw.canonicalPath : undefined,
    title,
    seoTitle: typeof raw.seoTitle === 'string' ? raw.seoTitle : title,
    seoDescription: typeof raw.seoDescription === 'string' ? raw.seoDescription : excerpt,
    keywords: Array.isArray(raw.keywords) ? raw.keywords as string[] : [],
    tags: Array.isArray(raw.tags) ? raw.tags as string[] : undefined,
    seoMetadata: raw.seoMetadata as AutopilotArticleDraft['seoMetadata'],
    categoryLabel: (typeof raw.categoryLabel === 'string' ? raw.categoryLabel : 'Credit Cards') as AutopilotArticleDraft['categoryLabel'],
    categorySlug: (typeof raw.categorySlug === 'string' ? raw.categorySlug : 'credit-cards') as AutopilotArticleDraft['categorySlug'],
    readTime: typeof raw.readTime === 'string' ? raw.readTime : '5 min read',
    excerpt,
    bodyMarkdown: typeof raw.bodyMarkdown === 'string' ? raw.bodyMarkdown : '',
    keyTakeaways: Array.isArray(raw.keyTakeaways) ? raw.keyTakeaways as string[] : [],
    faqs: Array.isArray(raw.faqs) ? raw.faqs as AutopilotArticleDraft['faqs'] : [],
    sourceReferences: Array.isArray(raw.sourceReferences) ? raw.sourceReferences as AutopilotArticleDraft['sourceReferences'] : [],
    internalLinks: Array.isArray(raw.internalLinks) ? raw.internalLinks as AutopilotArticleDraft['internalLinks'] : [],
    offerMeta: raw.offerMeta as AutopilotArticleDraft['offerMeta'],
    qualityCheck,
    status,
    modeCreated,
    scheduleSlotKey: typeof raw.scheduleSlotKey === 'string' ? raw.scheduleSlotKey : null,
    scheduledFor: typeof raw.scheduledFor === 'string' ? raw.scheduledFor : null,
    publishedAt: typeof raw.publishedAt === 'string' ? raw.publishedAt : null,
    expiresAt: typeof raw.expiresAt === 'string' ? raw.expiresAt : null,
    sourcePublishedAt: typeof raw.sourcePublishedAt === 'string' ? raw.sourcePublishedAt : null,
    sourceUrlHash: typeof raw.sourceUrlHash === 'string' ? raw.sourceUrlHash : null,
    reviewerName: typeof raw.reviewerName === 'string' ? raw.reviewerName : undefined,
    reviewerRole: typeof raw.reviewerRole === 'string' ? raw.reviewerRole : undefined,
    lastReviewedAt: typeof raw.lastReviewedAt === 'string' ? raw.lastReviewedAt : null,
    createdAt,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : createdAt,
    firestoreSyncedAt: typeof raw.firestoreSyncedAt === 'string' ? raw.firestoreSyncedAt : null,
    autoPublished: Boolean(raw.autoPublished),
    failureNote: typeof raw.failureNote === 'string' ? raw.failureNote : null,
  };
}

/**
 * Read complete private snapshots first, then recover older records from the
 * pre-migration contentArticles collection. New snapshots win on matching IDs.
 */
export async function loadDraftRecordsFromFirestore(
  db: Firestore
): Promise<AutopilotArticleDraft[]> {
  const [fullSnapshots, legacySnapshots] = await Promise.all([
    readOwnerDocuments<AutopilotArticleDraft>(db, FIRESTORE_AI_COLLECTIONS.aiAutopilotDrafts),
    readOwnerDocuments<Record<string, unknown>>(db, FIRESTORE_AI_COLLECTIONS.contentArticles),
  ]);
  const merged = new Map<string, AutopilotArticleDraft>();
  for (const legacy of legacySnapshots) {
    const id = String((legacy as Record<string, unknown>).id || '');
    if (id) merged.set(id, mapLegacyContentArticleToDraft(legacy, id));
  }
  for (const draft of fullSnapshots) merged.set(draft.id, draft);
  return Array.from(merged.values());
}

/** Read transaction-managed quota counters without replacing their atomic writer. */
export async function loadWeeklyQuotasFromFirestore(
  db: Firestore
): Promise<Record<string, WeeklyQuotaRecord>> {
  const records = await readOwnerDocuments<WeeklyQuotaRecord & { id: string }>(
    db,
    FIRESTORE_AI_COLLECTIONS.aiWeeklyQuotas
  );
  return Object.fromEntries(
    records.map((record) => {
      const isoWeekKey = record.isoWeekKey || record.id;
      return [isoWeekKey, { ...record, isoWeekKey }];
    })
  );
}

/** Read transaction-managed scheduler leases without bypassing lease transactions. */
export async function loadSchedulerLocksFromFirestore(
  db: Firestore
): Promise<Record<string, SchedulerLockRecord>> {
  const records = await readOwnerDocuments<SchedulerLockRecord & { id: string }>(
    db,
    FIRESTORE_AI_COLLECTIONS.aiSchedulerLocks
  );
  return Object.fromEntries(
    records.map((record) => {
      const slotKey = record.slotKey || record.id;
      return [slotKey, { ...record, slotKey }];
    })
  );
}


/**
 * Full-state hydration and reconciliation helpers. Removed records are hidden by
 * owner-scoped tombstones rather than physically deleted, so a stale process can
 * never make an old record visible again merely by replaying an upsert.
 */
const TOMBSTONE_COLLECTION = 'aiAutopilotTombstones';
const METADATA_COLLECTION = 'aiAutopilotMetadata';
const STORE_COLLECTIONS = {
  sources: DOMAIN_COLLECTIONS.sources,
  researchQueue: DOMAIN_COLLECTIONS.researchQueue,
  drafts: FIRESTORE_AI_COLLECTIONS.aiAutopilotDrafts,
  logs: DOMAIN_COLLECTIONS.logs,
  weeklyQuotas: FIRESTORE_AI_COLLECTIONS.aiWeeklyQuotas,
  schedulerLocks: FIRESTORE_AI_COLLECTIONS.aiSchedulerLocks,
  adminSessions: FIRESTORE_AI_COLLECTIONS.adminSessions,
  adminSecurityEvents: FIRESTORE_AI_COLLECTIONS.adminSecurityEvents,
} as const;

type StoreCollectionKey = keyof typeof STORE_COLLECTIONS;

function tombstoneDocumentId(collectionKey: StoreCollectionKey, recordId: string): string {
  return `${collectionKey}__${recordId}`;
}

async function loadTombstones(db: Firestore): Promise<Set<string>> {
  const snapshot = await db.collection(TOMBSTONE_COLLECTION)
    .where('ownerId', '==', AUTHORIZED_OWNER_UID).get();
  return new Set(snapshot.docs.map((doc) => String(doc.data().key || doc.id)));
}

async function loadVisibleRecords<T>(
  db: Firestore,
  collectionKey: StoreCollectionKey,
  tombstones: Set<string>
): Promise<T[]> {
  const rows = await readOwnerDocuments<T & { id: string }>(db, STORE_COLLECTIONS[collectionKey]);
  return rows.filter((row) => !tombstones.has(`${collectionKey}__${row.id}`));
}

/** Hydrate every durable domain collection plus owner metadata before serving requests. */
export async function loadCompleteAutopilotStateFromFirestore(
  db: Firestore,
  initial: AutopilotStoreState
): Promise<AutopilotStoreState> {
  const tombstones = await loadTombstones(db);
  const [sources, researchQueue, drafts, logs, quotas, locks, metadata, sessions, securityEvents, settings] =
    await Promise.all([
      loadVisibleRecords<AutopilotSource>(db, 'sources', tombstones),
      loadVisibleRecords<ResearchQueueItem>(db, 'researchQueue', tombstones),
      loadDraftRecordsFromFirestore(db).then((rows) => rows.filter((row) => !tombstones.has('drafts__' + row.id))),
      loadVisibleRecords<AutopilotExecutionLog>(db, 'logs', tombstones),
      loadVisibleRecords<WeeklyQuotaRecord & { id: string }>(db, 'weeklyQuotas', tombstones),
      loadVisibleRecords<SchedulerLockRecord & { id: string }>(db, 'schedulerLocks', tombstones),
      db.collection(METADATA_COLLECTION).doc(AUTHORIZED_OWNER_UID).get(),
      db.collection(STORE_COLLECTIONS.adminSessions).where('ownerUid', '==', AUTHORIZED_OWNER_UID).limit(60).get(),
      db.collection(STORE_COLLECTIONS.adminSecurityEvents).where('ownerId', '==', AUTHORIZED_OWNER_UID).limit(500).get(),
      loadSettingsFromFirestore(db),
    ]);

  const metadataData = metadata.exists && metadata.data()?.ownerId === AUTHORIZED_OWNER_UID
    ? normalizeFirestoreValue(metadata.data()) as { knownExternalArticles?: { title: string; slug: string }[]; pausedOfferIds?: string[] }
    : {};

  const state: AutopilotStoreState = {
    ...initial,
    sources: sources.length ? sources : [...tombstones].some((key) => key.startsWith('sources__')) ? [] : initial.sources,
    researchQueue,
    drafts,
    settings: settings ? {
      ...initial.settings,
      ...settings,
      minQualityScore: Math.max(85, Number(settings.minQualityScore ?? 85)),
      weeklyAiLimit: Math.min(3, Math.max(1, Number(settings.weeklyAiLimit ?? 3))),
      publicDisplayDays: 10,
      hideBaselineArticles: true,
    } : initial.settings,
    logs: logs.slice(0, 120),
    knownExternalArticles: Array.isArray(metadataData.knownExternalArticles)
      ? metadataData.knownExternalArticles : initial.knownExternalArticles,
    weeklyQuotas: Object.fromEntries(quotas.map((row) => {
      const key = row.isoWeekKey || row.id;
      return [key, { ...row, isoWeekKey: key }];
    })),
    schedulerLocks: Object.fromEntries(locks.map((row) => {
      const key = row.slotKey || row.id;
      return [key, { ...row, slotKey: key }];
    })),
    pausedOfferIds: Array.isArray(metadataData.pausedOfferIds) ? metadataData.pausedOfferIds : [],
    adminSessions: sessions.docs
      .filter((doc) => !tombstones.has('adminSessions__' + doc.id))
      .map((doc) => normalizeFirestoreValue({ ...doc.data(), sessionId: doc.id })) as AutopilotStoreState['adminSessions'],
    adminSecurityEvents: securityEvents.docs
      .filter((doc) => !tombstones.has('adminSecurityEvents__' + doc.id))
      .map((doc) => normalizeFirestoreValue({ ...doc.data(), id: doc.id })) as AutopilotStoreState['adminSecurityEvents'],
  };
  return state;
}

async function reconcileOwnerRecords<T extends PersistableRecord>(
  db: Firestore,
  collectionKey: StoreCollectionKey,
  records: readonly T[]
): Promise<void> {
  const collectionName = STORE_COLLECTIONS[collectionKey];
  const ownerField = collectionKey === 'adminSessions' ? 'ownerUid' : 'ownerId';
  const existing = await db.collection(collectionName).where(ownerField, '==', AUTHORIZED_OWNER_UID).get();
  const currentIds = new Set(records.map((record) => record.id));
  const deleted = existing.docs.filter((doc) => !currentIds.has(doc.id));
  const total = Math.max(records.length, deleted.length);

  // At most 150 tombstone writes plus 300 upsert/tombstone-delete writes per batch.
  for (let offset = 0; offset < total; offset += 150) {
    const batch = db.batch();
    for (const doc of deleted.slice(offset, offset + 150)) {
      batch.set(db.collection(TOMBSTONE_COLLECTION).doc(tombstoneDocumentId(collectionKey, doc.id)), {
        ownerId: AUTHORIZED_OWNER_UID,
        key: `${collectionKey}__${doc.id}`,
        collectionKey,
        recordId: doc.id,
        createdAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    }
    for (const record of records.slice(offset, offset + 150)) {
      if (!record.id || record.id.includes('/')) throw new Error('A persisted record has an invalid document ID.');
      batch.set(db.collection(collectionName).doc(record.id), {
        ...record,
        ...(collectionKey === 'adminSessions' ? { ownerUid: AUTHORIZED_OWNER_UID } : { ownerId: AUTHORIZED_OWNER_UID }),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      batch.delete(db.collection(TOMBSTONE_COLLECTION).doc(tombstoneDocumentId(collectionKey, record.id)));
    }
    await batch.commit();
  }
}

/**
 * One-time, create-only import of a legacy JSON snapshot. Existing Firestore
 * documents and tombstones always win; this helper never deletes or overwrites.
 * It must be called only after an explicit owner-approved migration opt-in.
 */
export async function migrateAutopilotStateCreateOnly(
  db: Firestore,
  state: AutopilotStoreState
): Promise<{ created: number; existing: number; tombstoned: number }> {
  let created = 0;
  let existing = 0;
  let tombstoned = 0;

  const importRecords = async <T extends PersistableRecord>(
    collectionKey: StoreCollectionKey,
    records: readonly T[]
  ) => {
    for (const record of records) {
      if (!record.id || record.id.includes('/')) throw new Error('A migration record has an invalid document ID.');
      const target = db.collection(STORE_COLLECTIONS[collectionKey]).doc(record.id);
      const tombstone = db.collection(TOMBSTONE_COLLECTION).doc(tombstoneDocumentId(collectionKey, record.id));
      const outcome = await db.runTransaction(async (transaction) => {
        const targetSnapshot = await transaction.get(target);
        const tombstoneSnapshot = await transaction.get(tombstone);
        if (tombstoneSnapshot.exists) return 'tombstoned' as const;
        if (targetSnapshot.exists) return 'existing' as const;
        transaction.create(target, {
          ...record,
          ...(collectionKey === 'adminSessions' ? { ownerUid: AUTHORIZED_OWNER_UID } : { ownerId: AUTHORIZED_OWNER_UID }),
          migratedFrom: 'legacy-json',
          updatedAt: FieldValue.serverTimestamp(),
        });
        return 'created' as const;
      });
      if (outcome === 'created') created += 1;
      else if (outcome === 'existing') existing += 1;
      else tombstoned += 1;
    }
  };

  await importRecords('sources', state.sources);
  await importRecords('researchQueue', state.researchQueue);
  await importRecords('drafts', state.drafts);
  await importRecords('logs', state.logs.slice(0, 120));
  await importRecords('weeklyQuotas', Object.values(state.weeklyQuotas || {}).map((row) => ({ ...row, id: row.isoWeekKey })));
  await importRecords('schedulerLocks', Object.values(state.schedulerLocks || {}).map((row) => ({ ...row, id: row.slotKey })));
  await importRecords('adminSessions', (state.adminSessions || []).map((row) => ({ ...row, id: row.sessionId })));
  await importRecords('adminSecurityEvents', (state.adminSecurityEvents || []).map((row) => ({ ...row, id: row.id })));

  const settingsRef = db.collection(FIRESTORE_AI_COLLECTIONS.aiContentSettings).doc('autopilot-config');
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(settingsRef);
    if (!snapshot.exists) {
      transaction.create(settingsRef, {
        ownerId: AUTHORIZED_OWNER_UID,
        ...state.settings,
        updatedAt: FieldValue.serverTimestamp(),
      });
      created += 1;
    } else {
      existing += 1;
    }
  });

  const metadataRef = db.collection(METADATA_COLLECTION).doc(AUTHORIZED_OWNER_UID);
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(metadataRef);
    if (!snapshot.exists) {
      transaction.create(metadataRef, {
        ownerId: AUTHORIZED_OWNER_UID,
        knownExternalArticles: state.knownExternalArticles,
        pausedOfferIds: state.pausedOfferIds || [],
        updatedAt: FieldValue.serverTimestamp(),
      });
      created += 1;
    } else {
      existing += 1;
    }
  });

  return { created, existing, tombstoned };
}

/**
 * Persist a complete snapshot using upserts plus tombstones. This is a reconciliation
 * primitive, not yet wired into request handlers: callers must serialize writes and
 * await completion before returning success.
 */
export async function saveCompleteAutopilotStateToFirestore(
  db: Firestore,
  state: AutopilotStoreState
): Promise<void> {
  await Promise.all([
    reconcileOwnerRecords(db, 'sources', state.sources),
    reconcileOwnerRecords(db, 'researchQueue', state.researchQueue),
    reconcileOwnerRecords(db, 'drafts', state.drafts),
    reconcileOwnerRecords(db, 'logs', state.logs.slice(0, 120)),
    // Quotas and scheduler leases are transaction-owned; generic snapshots must never overwrite them.
    saveSettingsToFirestore(db, state.settings),
    db.collection(METADATA_COLLECTION).doc(AUTHORIZED_OWNER_UID).set({
      ownerId: AUTHORIZED_OWNER_UID,
      knownExternalArticles: state.knownExternalArticles,
      pausedOfferIds: state.pausedOfferIds || [],
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true }),
  ]);
}
