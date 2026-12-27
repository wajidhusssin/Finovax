import { randomUUID } from 'node:crypto';
import { FieldValue, type DocumentReference, type Firestore } from 'firebase-admin/firestore';
import { AUTHORIZED_OWNER_UID } from './backendValidator.ts';
import type { AutopilotStoreState } from './types.ts';

const GENERATIONS = 'aiAutopilotSnapshotGenerations';
const MANIFESTS = 'aiAutopilotSnapshotManifests';
const DOMAINS = ['sources', 'researchQueue', 'drafts', 'logs'] as const;
type Domain = typeof DOMAINS[number];
type Payload = Pick<AutopilotStoreState, 'sources' | 'researchQueue' | 'drafts' | 'logs' | 'settings' | 'knownExternalArticles' | 'pausedOfferIds'>;
type Manifest = { ownerId: string; activeGenerationId: string; previousGenerationId: string | null; revision: number };

function payloadOf(state: AutopilotStoreState): Payload {
  return { sources: state.sources, researchQueue: state.researchQueue, drafts: state.drafts, logs: state.logs.slice(0, 120), settings: state.settings, knownExternalArticles: state.knownExternalArticles, pausedOfferIds: state.pausedOfferIds || [] };
}
function validateId(id: string) {
  if (!id || id.includes('/')) throw new Error('Snapshot contains an invalid record ID.');
}
async function writeDomain(db: Firestore, generation: DocumentReference, domain: Domain, records: readonly { id: string }[]) {
  for (let offset = 0; offset < records.length; offset += 400) {
    const batch = db.batch();
    for (const record of records.slice(offset, offset + 400)) {
      validateId(record.id);
      batch.create(generation.collection(domain).doc(record.id), { ...record, ownerId: AUTHORIZED_OWNER_UID });
    }
    await batch.commit();
  }
}
async function readDomain<T>(generation: FirebaseFirestore.DocumentReference, domain: Domain, expected: number): Promise<T[]> {
  if (!Number.isInteger(expected) || expected < 0) throw new Error('Snapshot manifest contains invalid record counts.');
  const result = await generation.collection(domain).get();
  if (result.size !== expected) throw new Error(`Snapshot validation failed for ${domain}: expected ${expected}, received ${result.size}.`);
  return result.docs.map((doc) => {
    const data = doc.data();
    if (data.ownerId !== AUTHORIZED_OWNER_UID) throw new Error(`Snapshot owner validation failed for ${domain}.`);
    return { ...data, id: doc.id } as T;
  });
}

/** Publish a complete immutable generation only after every document verifies on read-back. */
export async function saveVersionedAutopilotSnapshot(db: Firestore, state: AutopilotStoreState): Promise<Manifest> {
  const manifestRef = db.collection(MANIFESTS).doc(AUTHORIZED_OWNER_UID);
  const manifestSnapshot = await manifestRef.get();
  if (manifestSnapshot.exists && manifestSnapshot.data()?.ownerId !== AUTHORIZED_OWNER_UID) {
    throw new Error('The owner snapshot manifest identity is invalid; refusing to overwrite it.');
  }
  const current = manifestSnapshot.exists ? manifestSnapshot.data() as Manifest : null;
  if (current && (!Number.isInteger(current.revision) || current.revision < 1 || !current.activeGenerationId)) {
    throw new Error('The owner snapshot manifest is invalid; refusing to publish over it.');
  }
  const baseRevision = current?.revision ?? 0;
  const generationId = randomUUID();
  const generation = db.collection(GENERATIONS).doc(generationId);
  const payload = payloadOf(state);
  const counts = Object.fromEntries(DOMAINS.map((domain) => [domain, payload[domain].length])) as Record<Domain, number>;

  await generation.create({ ownerId: AUTHORIZED_OWNER_UID, generationId, schemaVersion: 1, counts, status: 'prepared', createdAt: FieldValue.serverTimestamp() });
  await Promise.all(DOMAINS.map((domain) => writeDomain(db, generation, domain, payload[domain] as readonly { id: string }[])));
  const stateBatch = db.batch();
  const settingsRef = generation.collection('state').doc('settings');
  const metadataRef = generation.collection('state').doc('metadata');
  stateBatch.create(settingsRef, { ownerId: AUTHORIZED_OWNER_UID, value: payload.settings });
  stateBatch.create(metadataRef, { ownerId: AUTHORIZED_OWNER_UID, knownExternalArticles: payload.knownExternalArticles, pausedOfferIds: payload.pausedOfferIds });
  await stateBatch.commit();

  await Promise.all(DOMAINS.map((domain) => readDomain(generation, domain, counts[domain])));
  const [settingsCheck, metadataCheck] = await Promise.all([settingsRef.get(), metadataRef.get()]);
  if (!settingsCheck.exists || !metadataCheck.exists || settingsCheck.data()?.ownerId !== AUTHORIZED_OWNER_UID || metadataCheck.data()?.ownerId !== AUTHORIZED_OWNER_UID) {
    throw new Error('Snapshot state documents failed read-back validation.');
  }

  const published: Manifest = { ownerId: AUTHORIZED_OWNER_UID, activeGenerationId: generationId, previousGenerationId: current?.activeGenerationId || null, revision: baseRevision + 1 };
  await db.runTransaction(async (transaction) => {
    const latest = await transaction.get(manifestRef);
    const latestData = latest.exists && latest.data()?.ownerId === AUTHORIZED_OWNER_UID ? latest.data() as Manifest : null;
    if ((latestData?.revision ?? 0) !== baseRevision) throw new Error('Snapshot publication conflict: another writer committed a newer generation. Rehydrate before retrying.');
    transaction.set(manifestRef, published);
    transaction.set(generation, { ownerId: AUTHORIZED_OWNER_UID, generationId, schemaVersion: 1, counts, status: 'committed', createdAt: FieldValue.serverTimestamp(), committedAt: FieldValue.serverTimestamp() }, { merge: true });
  });
  return published;
}

/** Read only the active manifest generation; null means legacy collections are still authoritative. */
export async function loadVersionedAutopilotSnapshot(db: Firestore): Promise<Payload | null> {
  const manifest = await db.collection(MANIFESTS).doc(AUTHORIZED_OWNER_UID).get();
  if (!manifest.exists) return null;
  if (manifest.data()?.ownerId !== AUTHORIZED_OWNER_UID) {
    throw new Error('The owner snapshot manifest identity is invalid; refusing legacy fallback.');
  }
  const pointer = manifest.data() as Manifest;
  if (!pointer.activeGenerationId || !Number.isInteger(pointer.revision) || pointer.revision < 1) throw new Error('The owner snapshot manifest is invalid; refusing legacy fallback.');
  const generation = db.collection(GENERATIONS).doc(pointer.activeGenerationId);
  const headerSnapshot = await generation.get();
  const header = headerSnapshot.data();
  if (!headerSnapshot.exists || header?.ownerId !== AUTHORIZED_OWNER_UID || header.status !== 'committed' || header.generationId !== pointer.activeGenerationId) throw new Error('The active owner snapshot generation is missing or uncommitted.');
  const counts = header.counts as Record<Domain, number>;
  if (!counts || DOMAINS.some((domain) => !Number.isInteger(counts[domain]) || counts[domain] < 0)) throw new Error('The active owner snapshot has invalid record counts.');
  const [sources, researchQueue, drafts, logs] = await Promise.all([
    readDomain<AutopilotStoreState['sources'][number]>(generation, 'sources', counts?.sources),
    readDomain<AutopilotStoreState['researchQueue'][number]>(generation, 'researchQueue', counts?.researchQueue),
    readDomain<AutopilotStoreState['drafts'][number]>(generation, 'drafts', counts?.drafts),
    readDomain<AutopilotStoreState['logs'][number]>(generation, 'logs', counts?.logs),
  ]);
  const [settingsDoc, metadataDoc] = await Promise.all([generation.collection('state').doc('settings').get(), generation.collection('state').doc('metadata').get()]);
  if (!settingsDoc.exists || !metadataDoc.exists || settingsDoc.data()?.ownerId !== AUTHORIZED_OWNER_UID || metadataDoc.data()?.ownerId !== AUTHORIZED_OWNER_UID) throw new Error('The active owner snapshot is incomplete; refusing legacy fallback.');
  const metadata = metadataDoc.data()!;
  return {
    sources, researchQueue, drafts, logs,
    settings: settingsDoc.data()!.value as AutopilotStoreState['settings'],
    knownExternalArticles: Array.isArray(metadata.knownExternalArticles) ? metadata.knownExternalArticles : [],
    pausedOfferIds: Array.isArray(metadata.pausedOfferIds) ? metadata.pausedOfferIds : [],
  };
}
