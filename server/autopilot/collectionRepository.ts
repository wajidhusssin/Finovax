import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, type DocumentData } from 'firebase-admin/firestore';
import { DEFAULT_AUTOPILOT_SETTINGS, DEFAULT_US_FINANCIAL_SOURCES, EXISTING_PUBLIC_ARTICLES_SEED } from './store.ts';
import type {
  AutopilotArticleDraft,
  AutopilotExecutionLog,
  AutopilotSettings,
  AutopilotSource,
  AutopilotStoreState,
  ResearchQueueItem,
} from './types.ts';

const OWNER_COLLECTION = 'autopilotOwners';
const SCHEMA_VERSION = 2;
const LIMITS = { sources: 100, researchQueue: 200, drafts: 100, logs: 120, knownExternalArticles: 500 } as const;

function ownerUid(): string {
  const uid = process.env.FINOVAX_OWNER_UID?.trim();
  if (!uid || uid.includes('/')) throw new Error('A valid FINOVAX_OWNER_UID is required for Autopilot Firestore access.');
  return uid;
}

function database() {
  const projectId = (process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || '').trim();
  if (!projectId || /^(MY_|YOUR_|REPLACE_|demo-|placeholder)/i.test(projectId)) {
    throw new Error('FIREBASE_PROJECT_ID must identify the intended Firebase project.');
  }
  const existing = getApps().find((app) => app.options.projectId === projectId);
  const app = existing ?? initializeApp({ credential: applicationDefault(), projectId });
  const databaseId = process.env.FIREBASE_DATABASE_ID?.trim();
  return databaseId ? getFirestore(app, databaseId) : getFirestore(app);
}

function ownerRef() {
  return database().collection(OWNER_COLLECTION).doc(ownerUid());
}

function cleanId(id: string): string {
  const value = id.trim();
  if (!value || value.includes('/')) throw new Error('A non-empty Firestore-safe record ID is required.');
  return value;
}

function asRecord<T>(data: DocumentData): T {
  const { id: _ignored, ...value } = data;
  return value as T;
}

/** Create the small owner metadata document and seed defaults only when it is absent. */
export async function initializeCollectionAutopilotStore(): Promise<void> {
  const ref = ownerRef();
  await database().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists) {
      const version = snap.get('schemaVersion');
      if (version !== SCHEMA_VERSION) throw new Error(`Unsupported Autopilot schema version: ${String(version)}`);
      return;
    }
    tx.create(ref, {
      schemaVersion: SCHEMA_VERSION,
      settings: DEFAULT_AUTOPILOT_SETTINGS,
      revision: 1,
      schedulerLease: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  const sourceCollection = ref.collection('sources');
  const sourceSnapshot = await sourceCollection.limit(1).get();
  if (sourceSnapshot.empty) {
    const batch = database().batch();
    for (const source of DEFAULT_US_FINANCIAL_SOURCES) {
      batch.create(sourceCollection.doc(cleanId(source.id)), source);
    }
    await batch.commit();
  }

  const knownCollection = ref.collection('knownExternalArticles');
  const knownSnapshot = await knownCollection.limit(1).get();
  if (knownSnapshot.empty) {
    const batch = database().batch();
    for (const article of EXISTING_PUBLIC_ARTICLES_SEED) {
      batch.create(knownCollection.doc(cleanId(article.slug)), article);
    }
    await batch.commit();
  }
}

/** Bounded compatibility snapshot for existing business logic. Never returns unbounded history. */
export async function loadCollectionAutopilotSnapshot(): Promise<AutopilotStoreState> {
  const ref = ownerRef();
  const [owner, sources, queue, drafts, logs, known] = await Promise.all([
    ref.get(),
    ref.collection('sources').limit(LIMITS.sources).get(),
    ref.collection('researchQueue').orderBy('discoveredAt', 'desc').limit(LIMITS.researchQueue).get(),
    ref.collection('drafts').orderBy('updatedAt', 'desc').limit(LIMITS.drafts).get(),
    ref.collection('logs').orderBy('startedAt', 'desc').limit(LIMITS.logs).get(),
    ref.collection('knownExternalArticles').limit(LIMITS.knownExternalArticles).get(),
  ]);
  if (!owner.exists) throw new Error('Autopilot owner store is not initialized.');
  if (owner.get('schemaVersion') !== SCHEMA_VERSION) throw new Error('Unsupported Autopilot schema version.');

  return {
    version: 1,
    sources: sources.docs.map((d) => ({ id: d.id, ...asRecord<Omit<AutopilotSource, 'id'>>(d.data()) })),
    researchQueue: queue.docs.map((d) => ({ id: d.id, ...asRecord<Omit<ResearchQueueItem, 'id'>>(d.data()) })),
    drafts: drafts.docs.map((d) => ({ id: d.id, ...asRecord<Omit<AutopilotArticleDraft, 'id'>>(d.data()) })),
    settings: { ...DEFAULT_AUTOPILOT_SETTINGS, ...(owner.get('settings') as Partial<AutopilotSettings> | undefined) },
    logs: logs.docs.map((d) => ({ id: d.id, ...asRecord<Omit<AutopilotExecutionLog, 'id'>>(d.data()) })),
    knownExternalArticles: known.docs.map((d) => asRecord<{ title: string; slug: string }>(d.data())),
  };
}

export async function getCollectionAutopilotSettings(): Promise<AutopilotSettings> {
  const snap = await ownerRef().get();
  if (!snap.exists || snap.get('schemaVersion') !== SCHEMA_VERSION) throw new Error('Autopilot owner store is not initialized.');
  return { ...DEFAULT_AUTOPILOT_SETTINGS, ...(snap.get('settings') as Partial<AutopilotSettings> | undefined) };
}

export async function updateCollectionAutopilotSettings(patch: Partial<AutopilotSettings>): Promise<void> {
  const ref = ownerRef();
  await database().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get('schemaVersion') !== SCHEMA_VERSION) throw new Error('Autopilot owner store is not initialized.');
    const current = { ...DEFAULT_AUTOPILOT_SETTINGS, ...(snap.get('settings') as Partial<AutopilotSettings> | undefined) };
    tx.update(ref, { settings: { ...current, ...patch }, revision: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
  });
}

export async function putAutopilotRecord<T extends { id: string }>(
  collection: 'sources' | 'researchQueue' | 'drafts' | 'logs',
  record: T
): Promise<void> {
  const id = cleanId(record.id);
  const { id: _id, ...data } = record;
  const parent = ownerRef();
  const recordRef = parent.collection(collection).doc(id);
  await database().runTransaction(async (tx) => {
    const owner = await tx.get(parent);
    if (!owner.exists || owner.get('schemaVersion') !== SCHEMA_VERSION) throw new Error('Autopilot owner store is not initialized.');
    tx.set(recordRef, { ...data, updatedAt: new Date().toISOString() }, { merge: true });
    tx.update(parent, { revision: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
  });
}

export async function deleteAutopilotRecord(
  collection: 'sources' | 'researchQueue' | 'drafts' | 'logs' | 'knownExternalArticles',
  id: string
): Promise<void> {
  const parent = ownerRef();
  const recordRef = parent.collection(collection).doc(cleanId(id));
  await database().runTransaction(async (tx) => {
    const owner = await tx.get(parent);
    if (!owner.exists || owner.get('schemaVersion') !== SCHEMA_VERSION) throw new Error('Autopilot owner store is not initialized.');
    tx.delete(recordRef);
    tx.update(parent, { revision: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
  });
}

export async function putKnownExternalArticle(article: { title: string; slug: string }): Promise<void> {
  const id = cleanId(article.slug);
  const parent = ownerRef();
  const recordRef = parent.collection('knownExternalArticles').doc(id);
  await database().runTransaction(async (tx) => {
    const owner = await tx.get(parent);
    if (!owner.exists || owner.get('schemaVersion') !== SCHEMA_VERSION) throw new Error('Autopilot owner store is not initialized.');
    tx.set(recordRef, article, { merge: true });
    tx.update(parent, { revision: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
  });
}

/** Public readers query only published drafts and never load private owner collections. */
export async function getCollectionPublishedArticles(limit = 100): Promise<AutopilotArticleDraft[]> {
  const safeLimit = Math.max(1, Math.min(Math.floor(limit), 200));
  const snapshot = await ownerRef().collection('drafts')
    .where('status', '==', 'Published')
    .orderBy('publishedAt', 'desc')
    .limit(safeLimit)
    .get();
  return snapshot.docs.map((d) => ({ id: d.id, ...asRecord<Omit<AutopilotArticleDraft, 'id'>>(d.data()) }));
}

export async function getCollectionPublishedArticleBySlug(slug: string): Promise<AutopilotArticleDraft | undefined> {
  const clean = slug.trim().toLowerCase();
  if (!clean) return undefined;
  const snapshot = await ownerRef().collection('drafts')
    .where('slug', '==', clean)
    .where('status', '==', 'Published')
    .limit(1)
    .get();
  const doc = snapshot.docs[0];
  return doc ? { id: doc.id, ...asRecord<Omit<AutopilotArticleDraft, 'id'>>(doc.data()) } : undefined;
}

export async function appendCollectionExecutionLog(log: AutopilotExecutionLog): Promise<void> {
  const ref = ownerRef().collection('logs').doc(cleanId(log.id));
  await ref.set(log);
  const old = await ownerRef().collection('logs').orderBy('startedAt', 'desc').offset(LIMITS.logs).limit(500).get();
  if (!old.empty) {
    const batch = database().batch();
    old.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }
  await ownerRef().update({ revision: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
}

export interface SchedulerLease {
  token: string;
  expiresAt: number;
}

/** Distributed lease: only one server instance may own a scheduler run at a time. */
export async function acquireAutopilotSchedulerLease(token: string, ttlMs = 5 * 60_000): Promise<boolean> {
  const ref = ownerRef();
  const now = Date.now();
  return database().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get('schemaVersion') !== SCHEMA_VERSION) throw new Error('Autopilot owner store is not initialized.');
    const lease = snap.get('schedulerLease') as SchedulerLease | null;
    if (lease && lease.expiresAt > now && lease.token !== token) return false;
    tx.update(ref, {
      schedulerLease: { token, expiresAt: now + Math.max(30_000, ttlMs) },
      updatedAt: FieldValue.serverTimestamp(),
    });
    return true;
  });
}

/** Extend an owned lease before it expires during a long-running cycle. */
export async function renewAutopilotSchedulerLease(token: string, ttlMs = 5 * 60_000): Promise<boolean> {
  const ref = ownerRef();
  const now = Date.now();
  return database().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get('schemaVersion') !== SCHEMA_VERSION) return false;
    const lease = snap.get('schedulerLease') as SchedulerLease | null;
    if (lease?.token !== token || lease.expiresAt <= now) return false;
    tx.update(ref, {
      schedulerLease: { token, expiresAt: now + Math.max(30_000, ttlMs) },
      updatedAt: FieldValue.serverTimestamp(),
    });
    return true;
  });
}

export async function releaseAutopilotSchedulerLease(token: string): Promise<void> {
  const ref = ownerRef();
  await database().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;
    const lease = snap.get('schedulerLease') as SchedulerLease | null;
    if (lease?.token === token) tx.update(ref, { schedulerLease: null, updatedAt: FieldValue.serverTimestamp() });
  });
}
