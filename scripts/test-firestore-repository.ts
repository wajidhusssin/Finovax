/**
 * Firestore repository integration test.
 * Run only against an isolated Firestore Emulator:
 * FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 GCLOUD_PROJECT=finovax-repository-test npx tsx scripts/test-firestore-repository.ts
 */
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.GCLOUD_PROJECT ||= 'finovax-repository-test';

const { getAdminFirestore } = await import('../server/autopilot/firestoreStore.ts');
const repository = await import('../server/autopilot/firestoreRepository.ts');
const { FIRESTORE_AI_COLLECTIONS } = await import('../server/autopilot/firestoreStore.ts');
const { AUTHORIZED_OWNER_UID } = await import('../server/autopilot/backendValidator.ts');

const db = getAdminFirestore();
if (!db) throw new Error('Firestore Emulator could not be initialized.');

const suffix = `repository-test-${Date.now()}`;
const sourceId = `${suffix}-source`;
const queueId = `${suffix}-queue`;
const logId = `${suffix}-log`;

const source = {
  id: sourceId, name: 'Emulator test source', organization: 'Test', url: 'https://example.test/feed',
  type: 'rss' as const, enabled: true, defaultCategory: 'Credit Cards' as const,
  trustTier: 'official-gov' as const, respectRobotsTxt: true, lastCheckedAt: null,
  lastStatus: 'never' as const, lastError: null, itemsDiscoveredCount: 0,
};
const queueItem = {
  id: queueId, sourceId, sourceName: source.name, sourceOrg: source.organization,
  sourceUrl: source.url, publishedAt: new Date().toISOString(), headline: 'Emulator test topic',
  summarySnippet: 'Test only', suggestedCategory: 'Credit Cards' as const, status: 'queued' as const,
  similarityScore: 0, duplicateOfTitle: null, draftId: null, error: null,
  discoveredAt: new Date().toISOString(),
};
const log = {
  id: logId, startedAt: new Date().toISOString(), finishedAt: new Date().toISOString(),
  trigger: 'manual' as const, status: 'success' as const, sourcesChecked: 1,
  topicsDiscovered: 1, articlesResearched: 0, draftsGenerated: 0, autoPublishedCount: 0,
  duplicatesSkipped: 0, failedJobsCount: 0, message: 'Emulator test only', errors: [],
};

try {
  await repository.saveSourcesToFirestore(db, [source]);
  await repository.saveResearchQueueToFirestore(db, [queueItem]);
  await repository.saveExecutionLogsToFirestore(db, [log]);

  const [sources, queue, logs] = await Promise.all([
    repository.loadSourcesFromFirestore(db),
    repository.loadResearchQueueFromFirestore(db),
    repository.loadExecutionLogsFromFirestore(db),
  ]);

  if (!sources.some((item) => item.id === sourceId)) throw new Error('Source round-trip failed.');
  if (!queue.some((item) => item.id === queueId)) throw new Error('Research queue round-trip failed.');
  if (!logs.some((item) => item.id === logId)) throw new Error('Execution log round-trip failed.');

  const stored = await db.collection(FIRESTORE_AI_COLLECTIONS.aiResearchQueue).doc(queueId).get();
  if (stored.data()?.ownerId !== AUTHORIZED_OWNER_UID) throw new Error('Owner scope was not applied.');

  console.log('Firestore repository emulator tests passed.');
} finally {
  await Promise.all([
    db.collection(FIRESTORE_AI_COLLECTIONS.aiContentSources).doc(sourceId).delete(),
    db.collection(FIRESTORE_AI_COLLECTIONS.aiResearchQueue).doc(queueId).delete(),
    db.collection(FIRESTORE_AI_COLLECTIONS.aiActivityLogs).doc(logId).delete(),
  ]);
}
