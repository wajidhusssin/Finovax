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
const { Timestamp } = await import('firebase-admin/firestore');
process.env.FINOVAX_AUTOPILOT_STORAGE = 'firestore';
const { DEFAULT_AUTOPILOT_SETTINGS, initializeAutopilotStore, loadAutopilotStore, persistAutopilotStore } = await import('../server/autopilot/store.ts');

const db = getAdminFirestore();
if (!db) throw new Error('Firestore Emulator could not be initialized.');

const suffix = `repository-test-${Date.now()}`;
const sourceId = `${suffix}-source`;
const queueId = `${suffix}-queue`;
const logId = `${suffix}-log`;
const draftId = `${suffix}-draft`;
const quotaId = `${suffix}-week`;
const lockId = `${suffix}-slot`;
const foreignQueueId = `${suffix}-foreign`;
const staleSourceId = `${suffix}-stale-source`;
const legacyArticleId = `${suffix}-legacy-article`;
const legacyQueueId = `${suffix}-legacy-queue`;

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
  await repository.saveSettingsToFirestore(db, {
    ...DEFAULT_AUTOPILOT_SETTINGS,
    automationEnabled: false,
    mode: 'Approval',
  });
  await repository.saveDraftRecordToFirestore(db, draftId, {
    id: draftId,
    title: 'Private emulator draft',
    status: 'Awaiting Approval',
    createdAt: new Date().toISOString(),
  });
  await db.collection(FIRESTORE_AI_COLLECTIONS.aiWeeklyQuotas).doc(quotaId).set({
    ownerId: AUTHORIZED_OWNER_UID,
    isoWeekKey: quotaId,
    aiPublishedCount: 1,
    updatedAt: Timestamp.fromDate(new Date()),
  });
  await db.collection(FIRESTORE_AI_COLLECTIONS.aiSchedulerLocks).doc(lockId).set({
    ownerId: AUTHORIZED_OWNER_UID,
    slotKey: lockId,
    leaseId: 'emulator-lease',
    status: 'running',
    outcome: 'pending',
    articleId: null,
    attemptCount: 1,
    leaseExpiresAt: Timestamp.fromDate(new Date(Date.now() + 60_000)),
    updatedAt: Timestamp.fromDate(new Date()),
  });
  await db.collection(FIRESTORE_AI_COLLECTIONS.contentArticles).doc(legacyArticleId).set({
    ownerId: AUTHORIZED_OWNER_UID,
    sourceType: 'ai',
    slug: 'legacy-emulator-article',
    title: 'Legacy Firestore article',
    seoTitle: 'Legacy Firestore article',
    seoDescription: 'Legacy record migration test',
    keywords: ['legacy'],
    categoryLabel: 'Credit Cards',
    categorySlug: 'credit-cards',
    readTime: '4 min read',
    excerpt: 'Legacy article excerpt',
    bodyMarkdown: 'Legacy article body',
    keyTakeaways: [],
    faqs: [],
    sourceReferences: [],
    internalLinks: [],
    qualityScore: 90,
    status: 'Published',
    publishedAt: Timestamp.fromDate(new Date()),
    createdAt: Timestamp.fromDate(new Date()),
    updatedAt: Timestamp.fromDate(new Date()),
  });
  await db.collection(FIRESTORE_AI_COLLECTIONS.aiResearchQueue).doc(foreignQueueId).set({
    ownerId: 'another-owner',
    id: foreignQueueId,
    headline: 'Must not be visible to this owner',
  });

  const [sources, queue, logs, settings, drafts, quotas, locks] = await Promise.all([
    repository.loadSourcesFromFirestore(db),
    repository.loadResearchQueueFromFirestore(db),
    repository.loadExecutionLogsFromFirestore(db),
    repository.loadSettingsFromFirestore(db),
    repository.loadDraftRecordsFromFirestore(db),
    repository.loadWeeklyQuotasFromFirestore(db),
    repository.loadSchedulerLocksFromFirestore(db),
  ]);

  if (!sources.some((item) => item.id === sourceId)) throw new Error('Source round-trip failed.');
  if (!queue.some((item) => item.id === queueId)) throw new Error('Research queue round-trip failed.');
  if (!logs.some((item) => item.id === logId)) throw new Error('Execution log round-trip failed.');
  if (!settings || settings.mode !== 'Approval' || settings.automationEnabled !== false) {
    throw new Error('Settings round-trip failed.');
  }
  const draft = drafts.find((item) => item.id === draftId);
  if (!draft || draft.status !== 'Awaiting Approval') throw new Error('Private draft round-trip failed.');
  const legacyDraft = drafts.find((item) => item.id === legacyArticleId);
  if (!legacyDraft || legacyDraft.status !== 'Published' || typeof legacyDraft.publishedAt !== 'string') {
    throw new Error('Legacy transactional article was not hydrated into a complete private draft.');
  }
  if (typeof draft.updatedAt !== 'string') throw new Error('Firestore draft timestamp was not normalized.');
  const transactionalArticle = await db.collection(FIRESTORE_AI_COLLECTIONS.contentArticles).doc(draftId).get();
  if (transactionalArticle.exists) throw new Error('Private draft storage leaked into the transactional article collection.');
  if (queue.some((item) => item.id === foreignQueueId)) throw new Error('Owner isolation failed for queue reads.');
  if (quotas[quotaId]?.aiPublishedCount !== 1) throw new Error('Weekly quota hydration failed.');
  if (locks[lockId]?.leaseId !== 'emulator-lease') throw new Error('Scheduler lock hydration failed.');
  if (typeof locks[lockId]?.leaseExpiresAt !== 'string') throw new Error('Scheduler lease timestamp was not normalized.');

  await db.collection(FIRESTORE_AI_COLLECTIONS.aiContentSources).doc(staleSourceId).set({
    ownerId: AUTHORIZED_OWNER_UID,
    id: staleSourceId,
    name: 'Tombstoned source',
  });
  await db.collection('aiAutopilotTombstones').doc('sources__' + staleSourceId).set({
    ownerId: AUTHORIZED_OWNER_UID,
    key: 'sources__' + staleSourceId,
    collectionKey: 'sources',
    recordId: staleSourceId,
  });
  const migrationResult = await repository.migrateAutopilotStateCreateOnly(db, {
    version: 1,
    sources: [{ ...source, name: 'Legacy value must not overwrite Firestore' }, {
      ...source, id: staleSourceId, name: 'Tombstoned legacy source',
    }],
    researchQueue: [{ ...queueItem, id: legacyQueueId, headline: 'Legacy topic imported once' }],
    drafts: [],
    settings: { ...DEFAULT_AUTOPILOT_SETTINGS, mode: 'Manual' },
    logs: [],
    knownExternalArticles: [{ title: 'Legacy metadata', slug: 'legacy-metadata' }],
    weeklyQuotas: {},
    schedulerLocks: {},
    pausedOfferIds: [],
    adminSessions: [],
    adminSecurityEvents: [],
  });
  if (migrationResult.created < 2) throw new Error('Create-only migration did not import missing records.');
  const preservedSource = await db.collection(FIRESTORE_AI_COLLECTIONS.aiContentSources).doc(sourceId).get();
  if (preservedSource.data()?.name !== source.name) throw new Error('Create-only migration overwrote an existing source.');
  const migratedQueue = await db.collection(FIRESTORE_AI_COLLECTIONS.aiResearchQueue).doc(legacyQueueId).get();
  if (!migratedQueue.exists) throw new Error('Create-only migration did not import a missing queue record.');
  const preservedSettings = await repository.loadSettingsFromFirestore(db);
  if (preservedSettings?.mode !== 'Approval') throw new Error('Create-only migration overwrote existing settings.');

  const hydrated = await repository.loadCompleteAutopilotStateFromFirestore(db, {
    version: 1,
    sources: [],
    researchQueue: [],
    drafts: [],
    settings: DEFAULT_AUTOPILOT_SETTINGS,
    logs: [],
    knownExternalArticles: [],
    weeklyQuotas: {},
    schedulerLocks: {},
    pausedOfferIds: [],
    adminSessions: [],
    adminSecurityEvents: [],
  });
  if (!hydrated.sources.some((item) => item.id === sourceId)) throw new Error('Complete state hydration lost a source.');
  if (hydrated.sources.some((item) => item.id === staleSourceId)) throw new Error('Tombstoned source was resurrected.');
  if (!hydrated.drafts.some((item) => item.id === draftId)) throw new Error('Complete state hydration lost a private draft.');
  if (!hydrated.drafts.some((item) => item.id === legacyArticleId)) throw new Error('Complete state hydration lost a legacy private article.');
  if (!hydrated.weeklyQuotas?.[quotaId]) throw new Error('Complete state hydration lost weekly quota state.');
  if (!hydrated.schedulerLocks?.[lockId]) throw new Error('Complete state hydration lost scheduler lease state.');

  const stored = await db.collection(FIRESTORE_AI_COLLECTIONS.aiResearchQueue).doc(queueId).get();
  if (stored.data()?.ownerId !== AUTHORIZED_OWNER_UID) throw new Error('Owner scope was not applied.');

  // Exercise the store-level serialized write queue with overlapping snapshots.
  // Both snapshots include both records, so a lost/reordered write is detectable.
  await initializeAutopilotStore();
  const baseline = loadAutopilotStore();
  const concurrentSourceA = { ...source, id: `${suffix}-concurrent-a`, name: 'Concurrent source A' };
  const concurrentSourceB = { ...source, id: `${suffix}-concurrent-b`, name: 'Concurrent source B' };
  const firstSnapshot = JSON.parse(JSON.stringify(baseline));
  firstSnapshot.sources = [...firstSnapshot.sources, concurrentSourceA];
  const secondSnapshot = JSON.parse(JSON.stringify(firstSnapshot));
  secondSnapshot.sources = [...secondSnapshot.sources, concurrentSourceB];
  await Promise.all([
    persistAutopilotStore(firstSnapshot),
    persistAutopilotStore(secondSnapshot),
  ]);
  const afterConcurrentWrites = await repository.loadSourcesFromFirestore(db);
  if (!afterConcurrentWrites.some((item) => item.id === concurrentSourceA.id) ||
      !afterConcurrentWrites.some((item) => item.id === concurrentSourceB.id)) {
    throw new Error('Serialized concurrent snapshots lost a source record.');
  }

  // Force a Firestore document-size failure, then prove that a later valid
  // snapshot is rejected instead of accidentally committing state that shared
  // in-memory references may have retained from the failed mutation.
  const failedMutationSource = {
    ...source,
    id: `${suffix}-oversized-failure`,
    name: 'Oversized failure probe',
    lastError: 'x'.repeat(1_100_000),
  };
  const laterMutationSource = {
    ...source,
    id: `${suffix}-later-after-failure`,
    name: 'Must not be persisted after failure',
  };
  const failedSnapshot = JSON.parse(JSON.stringify(loadAutopilotStore()));
  failedSnapshot.sources = [...failedSnapshot.sources, failedMutationSource, laterMutationSource];
  let durableWriteRejected = false;
  try {
    await persistAutopilotStore(failedSnapshot);
  } catch {
    durableWriteRejected = true;
  }
  if (!durableWriteRejected) {
    throw new Error('Oversized Firestore write unexpectedly succeeded; failure latch was not exercised.');
  }

  const laterSnapshot = JSON.parse(JSON.stringify(failedSnapshot));
  laterSnapshot.sources = laterSnapshot.sources.filter((item: { id: string }) => item.id !== failedMutationSource.id);
  let laterWriteBlocked = false;
  try {
    await persistAutopilotStore(laterSnapshot);
  } catch {
    laterWriteBlocked = true;
  }
  if (!laterWriteBlocked) {
    throw new Error('A later snapshot was accepted after a durable Firestore write failure.');
  }
  const afterFailure = await repository.loadSourcesFromFirestore(db);
  if (afterFailure.some((item) => item.id === laterMutationSource.id)) {
    throw new Error('A later mutation leaked into Firestore after a previous write failure.');
  }

  console.log('Firestore repository emulator tests passed.');
} finally {
  await Promise.all([
    db.collection(FIRESTORE_AI_COLLECTIONS.aiContentSources).doc(sourceId).delete(),
    db.collection(FIRESTORE_AI_COLLECTIONS.aiResearchQueue).doc(queueId).delete(),
    db.collection(FIRESTORE_AI_COLLECTIONS.aiActivityLogs).doc(logId).delete(),
    db.collection(FIRESTORE_AI_COLLECTIONS.aiAutopilotDrafts).doc(draftId).delete(),
    db.collection(FIRESTORE_AI_COLLECTIONS.contentArticles).doc(legacyArticleId).delete(),
    db.collection(FIRESTORE_AI_COLLECTIONS.aiWeeklyQuotas).doc(quotaId).delete(),
    db.collection(FIRESTORE_AI_COLLECTIONS.aiSchedulerLocks).doc(lockId).delete(),
    db.collection(FIRESTORE_AI_COLLECTIONS.aiResearchQueue).doc(foreignQueueId).delete(),
    db.collection(FIRESTORE_AI_COLLECTIONS.aiResearchQueue).doc(legacyQueueId).delete(),
    db.collection('aiAutopilotMetadata').doc(AUTHORIZED_OWNER_UID).delete(),
    db.collection(FIRESTORE_AI_COLLECTIONS.aiContentSources).doc(staleSourceId).delete(),
    db.collection(FIRESTORE_AI_COLLECTIONS.aiContentSources).doc(`${suffix}-concurrent-a`).delete(),
    db.collection(FIRESTORE_AI_COLLECTIONS.aiContentSources).doc(`${suffix}-concurrent-b`).delete(),
    db.collection(FIRESTORE_AI_COLLECTIONS.aiContentSources).doc(`${suffix}-oversized-failure`).delete(),
    db.collection(FIRESTORE_AI_COLLECTIONS.aiContentSources).doc(`${suffix}-later-after-failure`).delete(),
    db.collection('aiAutopilotTombstones').doc('sources__' + staleSourceId).delete(),
  ]);
}
