process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8085';
process.env.GCLOUD_PROJECT ||= 'finovax-snapshot-test';

const { getAdminFirestore } = await import('../server/autopilot/firestoreStore.ts');
const { AUTHORIZED_OWNER_UID } = await import('../server/autopilot/backendValidator.ts');
const { DEFAULT_AUTOPILOT_SETTINGS } = await import('../server/autopilot/store.ts');
const { loadVersionedAutopilotSnapshot, saveVersionedAutopilotSnapshot } = await import('../server/autopilot/firestoreSnapshotRepository.ts');

const db = getAdminFirestore();
if (!db) throw new Error('Firestore Emulator is unavailable.');
const manifestRef = db.collection('aiAutopilotSnapshotManifests').doc(AUTHORIZED_OWNER_UID);
const base = {
  version: 1,
  sources: [{ id: 'snapshot-source-a', name: 'Committed source A' }],
  researchQueue: [],
  drafts: [],
  settings: { ...DEFAULT_AUTOPILOT_SETTINGS, automationEnabled: false, mode: 'Approval' as const },
  logs: [],
  knownExternalArticles: [{ title: 'Snapshot metadata', slug: 'snapshot-metadata' }],
  weeklyQuotas: {},
  schedulerLocks: {},
  pausedOfferIds: ['offer-paused'],
  adminSessions: [],
  adminSecurityEvents: [],
};

try {
  await manifestRef.delete();
  const first = await saveVersionedAutopilotSnapshot(db, base as any);
  if (first.revision !== 1 || !first.activeGenerationId) throw new Error('First snapshot manifest was not published.');
  const firstRead = await loadVersionedAutopilotSnapshot(db);
  if (!firstRead || firstRead.sources[0]?.name !== 'Committed source A' || firstRead.pausedOfferIds[0] !== 'offer-paused') {
    throw new Error('Committed snapshot did not round-trip.');
  }

  const broken = {
    ...base,
    sources: [{ id: 'oversized-source', name: 'x'.repeat(1_100_000) }],
  };
  let failed = false;
  try {
    await saveVersionedAutopilotSnapshot(db, broken as any);
  } catch {
    failed = true;
  }
  if (!failed) throw new Error('Oversized snapshot unexpectedly committed.');
  const manifestAfterFailure = (await manifestRef.get()).data();
  if (manifestAfterFailure?.activeGenerationId !== first.activeGenerationId || manifestAfterFailure?.revision !== 1) {
    throw new Error('A failed generation changed the active manifest.');
  }
  const afterFailure = await loadVersionedAutopilotSnapshot(db);
  if (!afterFailure || afterFailure.sources[0]?.name !== 'Committed source A') {
    throw new Error('A failed generation became visible to readers.');
  }

  const competingA = { ...base, sources: [{ id: 'competing-a', name: 'Concurrent A' }] };
  const competingB = { ...base, sources: [{ id: 'competing-b', name: 'Concurrent B' }] };
  const outcomes = await Promise.allSettled([
    saveVersionedAutopilotSnapshot(db, competingA as any),
    saveVersionedAutopilotSnapshot(db, competingB as any),
  ]);
  const committed = outcomes.filter((outcome) => outcome.status === 'fulfilled');
  const rejected = outcomes.filter((outcome) => outcome.status === 'rejected');
  if (committed.length !== 1 || rejected.length !== 1) {
    throw new Error('Concurrent snapshot publishers did not enforce a single manifest winner.');
  }
  const finalRead = await loadVersionedAutopilotSnapshot(db);
  const finalManifest = (await manifestRef.get()).data();
  if (!finalRead || finalManifest?.revision !== 2 ||
      !['Concurrent A', 'Concurrent B'].includes(finalRead.sources[0]?.name)) {
    throw new Error('Manifest did not resolve to the winning concurrent generation.');
  }

  await manifestRef.set({ ownerId: 'unexpected-owner', activeGenerationId: 'foreign-generation', revision: 99 });
  let rejectedForeignRead = false;
  let rejectedForeignWrite = false;
  try {
    await loadVersionedAutopilotSnapshot(db);
  } catch {
    rejectedForeignRead = true;
  }
  try {
    await saveVersionedAutopilotSnapshot(db, base as any);
  } catch {
    rejectedForeignWrite = true;
  }
  if (!rejectedForeignRead || !rejectedForeignWrite) {
    throw new Error('A manifest with a mismatched owner identity was not rejected fail-closed.');
  }

  console.log('Versioned Firestore snapshot emulator tests passed.');
} finally {
  await manifestRef.delete();
}
