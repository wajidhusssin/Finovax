import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getApp, getApps, initializeApp, cert } from 'firebase-admin/app';
import {
  FieldValue,
  getFirestore,
  Timestamp,
  type Firestore,
} from 'firebase-admin/firestore';
import {
  AUTHORIZED_OWNER_UID,
  MAX_AI_WEEKLY_QUOTA,
  MIN_AI_PUBLISH_QUALITY_SCORE,
  buildAndValidatePublicArticleRecord,
  redactSensitiveText,
  validateContentArticleForWrite,
} from './backendValidator.ts';
import { computeExpiresAtIso, getIsoWeekKeyEt } from './freshness.ts';
import {
  DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS,
  sanitizeAdminAutoLogoutSettings,
  type AdminAutoLogoutSettings,
} from '../../src/utils/adminSecuritySettings.ts';
import type {
  AutopilotArticleDraft,
  AutopilotExecutionLog,
  AutopilotSettings,
  AutopilotSource,
  AutopilotStoreState,
  ResearchQueueItem,
  SchedulerLockRecord,
  WeeklyQuotaRecord,
} from './types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const FIRESTORE_AI_COLLECTIONS = {
  admins: 'admins',
  contentArticles: 'contentArticles',
  aiAutopilotDrafts: 'aiAutopilotDrafts',
  publicArticles: 'publicArticles',
  aiResearchQueue: 'aiResearchQueue',
  aiContentSources: 'aiContentSources',
  aiContentSettings: 'aiContentSettings',
  aiActivityLogs: 'aiActivityLogs',
  aiSchedulerLocks: 'aiSchedulerLocks',
  aiWeeklyQuotas: 'aiWeeklyQuotas',
  adminSessions: 'adminSessions',
  adminSecurityEvents: 'adminSecurityEvents',
} as const;

let cachedAdminDb: Firestore | null = null;
let adminInitError: string | null = null;

function resolveDatabaseId(): string | undefined {
  const envDb = process.env.VITE_FIREBASE_DATABASE_ID?.trim();
  if (envDb && envDb !== '(default)' && !/^(MY_|YOUR_|REPLACE_)/i.test(envDb)) {
    return envDb;
  }
  try {
    const cfgPath = path.resolve(__dirname, '..', '..', 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        firestoreDatabaseId?: string;
      };
      const dbId = parsed.firestoreDatabaseId?.trim();
      if (dbId && dbId !== '(default)' && !/^(MY_|YOUR_|REPLACE_)/i.test(dbId)) {
        return dbId;
      }
    }
  } catch {
    // Ignore optional config file errors
  }
  return undefined;
}

function resolveServiceAccount(): Record<string, string> | null {
  // If local Firestore Emulator host is explicitly set, provide safe dummy credentials for emulator test execution
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  if (emulatorHost) {
    const emulatorProject = process.env.GCLOUD_PROJECT?.trim() || 'finovax-rules-emulator-test';
    return {
      project_id: emulatorProject,
      client_email: `emulator@${emulatorProject}.iam.gserviceaccount.com`,
      private_key: '-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQC3v\n-----END PRIVATE KEY-----\n',
    };
  }

  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson) as Record<string, string>;
      if (parsed.project_id && parsed.client_email && parsed.private_key) {
        return parsed;
      }
    } catch {
      adminInitError = 'FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.';
      return null;
    }
  }

  const secretPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH?.trim();
  if (secretPath && fs.existsSync(secretPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(secretPath, 'utf8')) as Record<string, string>;
      if (parsed.project_id && parsed.client_email && parsed.private_key) {
        return parsed;
      }
    } catch {
      adminInitError = 'FIREBASE_SERVICE_ACCOUNT_PATH does not contain valid credentials JSON.';
      return null;
    }
  }

  return null;
}

export function isAdminFirestoreConfigured(): boolean {
  return resolveServiceAccount() !== null;
}

export function getAdminFirestoreStatus(): {
  adminSdkConfigured: boolean;
  initError: string | null;
} {
  return {
    adminSdkConfigured: resolveServiceAccount() !== null,
    initError: adminInitError,
  };
}

/**
 * Returns initialized Firebase Admin Firestore instance only when FIREBASE_SERVICE_ACCOUNT_JSON
 * (or FIREBASE_SERVICE_ACCOUNT_PATH) is explicitly configured in the server environment.
 * Never logs or returns raw credentials.
 */
export function getAdminFirestore(): Firestore | null {
  if (cachedAdminDb) return cachedAdminDb;

  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  const emulatorMode = Boolean(emulatorHost);
  const serviceAccount = emulatorMode ? null : resolveServiceAccount();
  if (!emulatorMode && !serviceAccount) return null;

  try {
    const appName = 'finovax-admin-app';
    const existing = getApps().find((a) => a.name === appName);
    const projectId = emulatorMode
      ? process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'finovax-repository-test'
      : serviceAccount!.project_id;
    const app =
      existing ||
      initializeApp(
        emulatorMode
          ? { projectId }
          : {
              credential: cert(serviceAccount as unknown as { projectId: string; clientEmail: string; privateKey: string }),
              projectId,
            },
        appName
      );

    const databaseId = resolveDatabaseId();
    cachedAdminDb = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
    adminInitError = null;
    return cachedAdminDb;
  } catch (err) {
    adminInitError = redactSensitiveText(err instanceof Error ? err.message : String(err));
    return null;
  }
}

export async function verifyAdminAllowlistViaAdminSdk(uid: string): Promise<boolean> {
  const db = getAdminFirestore();
  if (!db) return true; // If Admin SDK is not enabled yet, rely on verified Firebase JWT checks in authGuard
  if (uid !== AUTHORIZED_OWNER_UID) return false;
  const snap = await db.collection(FIRESTORE_AI_COLLECTIONS.admins).doc(uid).get();
  return snap.exists && snap.data()?.role === 'owner';
}

function toTimestampOrNull(iso: string | null | undefined): Timestamp | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? Timestamp.fromMillis(ms) : null;
}

export function serializeContentArticleForFirestore(draft: AutopilotArticleDraft) {
  return {
    ownerId: AUTHORIZED_OWNER_UID,
    sourceType: draft.sourceType === 'manual' ? 'manual' : 'ai',
    slug: draft.slug,
    title: draft.title,
    seoTitle: draft.seoTitle,
    seoDescription: draft.seoDescription,
    keywords: draft.keywords,
    categoryLabel: draft.categoryLabel,
    categorySlug: draft.categorySlug,
    readTime: draft.readTime,
    excerpt: draft.excerpt,
    bodyMarkdown: draft.bodyMarkdown,
    keyTakeaways: draft.keyTakeaways,
    faqs: draft.faqs,
    sourceReferences: draft.sourceReferences,
    internalLinks: draft.internalLinks,
    ...(draft.offerMeta ? { offerMeta: draft.offerMeta } : { offerMeta: null }),
    qualityScore: Math.round(draft.qualityCheck?.overallScore ?? 0),
    qualityCheck: draft.qualityCheck,
    status: draft.status,
    scheduleSlotKey: draft.scheduleSlotKey ?? null,
    scheduledFor: toTimestampOrNull(draft.scheduledFor),
    publishedAt: toTimestampOrNull(draft.publishedAt),
    expiresAt: toTimestampOrNull(draft.expiresAt ?? null),
    researchItemId: draft.researchItemId ?? null,
    sourceUrlHash: draft.sourceUrlHash ?? null,
    autoPublished: Boolean(draft.autoPublished),
    failureNote: draft.failureNote ?? null,
    createdAt: toTimestampOrNull(draft.createdAt) || FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };
}

/**
 * Atomic Firestore Transaction:
 * Acquires or reclaims an expired lease for a Mon/Wed/Fri 9 AM ET slotKey and enforces weekly quota < 3.
 */
export async function acquireSlotLeaseTx(
  db: Firestore,
  params: {
    slotKey: string;
    isoWeekKey: string;
    leaseTtlMs?: number;
    weeklyLimit?: number;
  }
): Promise<
  | { acquired: true; lock: SchedulerLockRecord }
  | { acquired: false; reason: string }
> {
  const lockRef = db.collection(FIRESTORE_AI_COLLECTIONS.aiSchedulerLocks).doc(params.slotKey);
  const quotaRef = db.collection(FIRESTORE_AI_COLLECTIONS.aiWeeklyQuotas).doc(params.isoWeekKey);
  const leaseTtlMs = Math.max(30_000, params.leaseTtlMs ?? 90_000);
  const weeklyLimit = Math.max(1, Math.min(MAX_AI_WEEKLY_QUOTA, params.weeklyLimit ?? MAX_AI_WEEKLY_QUOTA));

  return db.runTransaction(async (tx) => {
    const nowMs = Date.now();
    const [lockSnap, quotaSnap] = await Promise.all([tx.get(lockRef), tx.get(quotaRef)]);

    const quotaCount = quotaSnap.exists ? Number(quotaSnap.data()?.aiPublishedCount ?? 0) : 0;
    if (quotaCount >= weeklyLimit) {
      return {
        acquired: false,
        reason: `Weekly AI quota already full (${quotaCount}/${weeklyLimit}) for ${params.isoWeekKey}.`,
      };
    }

    if (lockSnap.exists) {
      const existing = lockSnap.data() || {};
      if (existing.status === 'completed' || existing.outcome === 'published' || existing.outcome === 'awaiting-approval') {
        return {
          acquired: false,
          reason: `Scheduled slot ${params.slotKey} is already occupied (${existing.outcome || 'completed'}).`,
        };
      }
      const existingLeaseMs = existing.leaseExpiresAt?.toMillis?.() ?? 0;
      if (existing.status === 'running' && existingLeaseMs > nowMs) {
        return {
          acquired: false,
          reason: `Scheduled slot ${params.slotKey} currently holds an active lease until ${new Date(existingLeaseMs).toISOString()}.`,
        };
      }
      const attempts = Number(existing.attemptCount ?? 0);
      if (attempts >= 3) {
        return {
          acquired: false,
          reason: `Scheduled slot ${params.slotKey} exceeded max recovery attempts (${attempts}/3).`,
        };
      }
    }

    const leaseId = crypto.randomUUID();
    const attemptCount = (lockSnap.exists ? Number(lockSnap.data()?.attemptCount ?? 0) : 0) + 1;
    const leaseExpiresIso = new Date(nowMs + leaseTtlMs).toISOString();
    const nowIso = new Date(nowMs).toISOString();

    tx.set(lockRef, {
      ownerId: AUTHORIZED_OWNER_UID,
      slotKey: params.slotKey,
      leaseId,
      status: 'running',
      outcome: 'pending',
      articleId: lockSnap.exists ? lockSnap.data()?.articleId ?? null : null,
      attemptCount,
      leaseExpiresAt: Timestamp.fromMillis(nowMs + leaseTtlMs),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      acquired: true,
      lock: {
        ownerId: AUTHORIZED_OWNER_UID,
        slotKey: params.slotKey,
        leaseId,
        status: 'running',
        outcome: 'pending',
        articleId: lockSnap.exists ? lockSnap.data()?.articleId ?? null : null,
        attemptCount,
        leaseExpiresAt: leaseExpiresIso,
        updatedAt: nowIso,
      },
    };
  });
}

export async function renewSlotLeaseTx(
  db: Firestore,
  slotKey: string,
  leaseId: string,
  leaseTtlMs = 90_000
): Promise<boolean> {
  const lockRef = db.collection(FIRESTORE_AI_COLLECTIONS.aiSchedulerLocks).doc(slotKey);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(lockRef);
    if (!snap.exists) return false;
    const data = snap.data() || {};
    if (data.status !== 'running' || data.leaseId !== leaseId) return false;
    tx.update(lockRef, {
      leaseExpiresAt: Timestamp.fromMillis(Date.now() + leaseTtlMs),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return true;
  });
}

/**
 * Atomic Publish Transaction (Admin SDK + Independent Validation):
 * - Validates full article payload & AI >= 85 score
 * - Checks & increments /aiWeeklyQuotas/{isoWeekKey} ONLY on AI publish (including manual Owner approval of AI draft)
 * - Does NOT count manual-authored articles against AI weekly quota
 * - Writes /contentArticles/{id} AND /publicArticles/{id} (without ownerId) atomically
 */
export async function publishArticleAtomicallyTx(
  db: Firestore,
  params: {
    draft: AutopilotArticleDraft;
    existingDrafts: AutopilotArticleDraft[];
    knownBaselineSlugs: Set<string>;
    weeklyLimit?: number;
    pausedOfferIds?: Set<string>;
  }
): Promise<AutopilotArticleDraft> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresIso = computeExpiresAtIso(nowIso);

  const candidate: AutopilotArticleDraft = {
    ...params.draft,
    status: 'Published',
    publishedAt: nowIso,
    expiresAt: expiresIso,
    updatedAt: nowIso,
  };

  const validated = validateContentArticleForWrite(candidate, {
    existingDrafts: params.existingDrafts,
    knownBaselineSlugs: params.knownBaselineSlugs,
    previousDraft: params.draft,
    pausedOfferIds: params.pausedOfferIds,
    nowMs,
  });

  const publicRecord = buildAndValidatePublicArticleRecord(
    validated,
    false,
    nowMs,
    params.pausedOfferIds
  );
  const isoWeekKey = getIsoWeekKeyEt(new Date(validated.publishedAt!));
  const weeklyLimit = Math.max(1, Math.min(MAX_AI_WEEKLY_QUOTA, params.weeklyLimit ?? MAX_AI_WEEKLY_QUOTA));
  const isAi = validated.sourceType !== 'manual';

  const contentRef = db.collection(FIRESTORE_AI_COLLECTIONS.contentArticles).doc(validated.id);
  const publicRef = db.collection(FIRESTORE_AI_COLLECTIONS.publicArticles).doc(validated.id);
  const quotaRef = db.collection(FIRESTORE_AI_COLLECTIONS.aiWeeklyQuotas).doc(isoWeekKey);
  const lockRef = validated.scheduleSlotKey
    ? db.collection(FIRESTORE_AI_COLLECTIONS.aiSchedulerLocks).doc(validated.scheduleSlotKey)
    : null;

  await db.runTransaction(async (tx) => {
    const existingContent = await tx.get(contentRef);
    if (existingContent.exists && existingContent.data()?.status === 'Published') {
      throw new Error('Duplicate publishing blocked: article is already Published in Firestore.');
    }

    if (isAi) {
      if ((validated.qualityCheck?.overallScore ?? 0) < MIN_AI_PUBLISH_QUALITY_SCORE) {
        throw new Error(`AI publish blocked: quality score must be at least ${MIN_AI_PUBLISH_QUALITY_SCORE}/100.`);
      }
      const quotaSnap = await tx.get(quotaRef);
      const currentAiCount = quotaSnap.exists ? Number(quotaSnap.data()?.aiPublishedCount ?? 0) : 0;
      if (currentAiCount >= weeklyLimit) {
        throw new Error(
          `Weekly AI quota limit reached (${currentAiCount}/${weeklyLimit}) for ${isoWeekKey}.`
        );
      }

      if (quotaSnap.exists) {
        tx.update(quotaRef, {
          aiPublishedCount: currentAiCount + 1,
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        tx.set(quotaRef, {
          ownerId: AUTHORIZED_OWNER_UID,
          isoWeekKey,
          aiPublishedCount: 1,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    }

    if (lockRef) {
      const lockSnap = await tx.get(lockRef);
      if (lockSnap.exists) {
        tx.update(lockRef, {
          status: 'completed',
          outcome: 'published',
          articleId: validated.id,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    }

    tx.set(contentRef, serializeContentArticleForFirestore(validated), { merge: true });
    tx.set(publicRef, {
      ...publicRecord,
      publishedAt: Timestamp.fromMillis(Date.parse(publicRecord.publishedAt)),
      expiresAt: Timestamp.fromMillis(Date.parse(publicRecord.expiresAt)),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return validated;
}

/**
 * Atomic Edit Transaction for Already-Published Articles:
 * Updates private /contentArticles and /publicArticles mirror atomically
 * WITHOUT resetting publishedAt or extending expiresAt.
 */
export async function updatePublishedArticleAtomicallyTx(
  db: Firestore,
  params: {
    updatedDraft: AutopilotArticleDraft;
    previousDraft: AutopilotArticleDraft;
    existingDrafts: AutopilotArticleDraft[];
    knownBaselineSlugs: Set<string>;
    pausedOfferIds?: Set<string>;
  }
): Promise<AutopilotArticleDraft> {
  const nowMs = Date.now();
  const validated = validateContentArticleForWrite(params.updatedDraft, {
    existingDrafts: params.existingDrafts,
    knownBaselineSlugs: params.knownBaselineSlugs,
    previousDraft: params.previousDraft,
    pausedOfferIds: params.pausedOfferIds,
    nowMs,
  });

  const publicRecord = buildAndValidatePublicArticleRecord(
    validated,
    validated.status !== 'Published',
    nowMs,
    params.pausedOfferIds
  );

  const contentRef = db.collection(FIRESTORE_AI_COLLECTIONS.contentArticles).doc(validated.id);
  const publicRef = db.collection(FIRESTORE_AI_COLLECTIONS.publicArticles).doc(validated.id);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(contentRef);
    if (snap.exists && snap.data()?.publishedAt) {
      const storedPubMs = snap.data()!.publishedAt.toMillis();
      const storedExpMs = snap.data()!.expiresAt?.toMillis?.() ?? storedPubMs + 10 * 24 * 60 * 60 * 1000;
      validated.publishedAt = new Date(storedPubMs).toISOString();
      validated.expiresAt = new Date(storedExpMs).toISOString();
    }

    tx.set(contentRef, serializeContentArticleForFirestore(validated), { merge: true });
    tx.set(
      publicRef,
      {
        ...publicRecord,
        publishedAt: Timestamp.fromMillis(Date.parse(validated.publishedAt!)),
        expiresAt: Timestamp.fromMillis(Date.parse(validated.expiresAt!)),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  });

  return validated;
}

/**
 * Non-destructive create-only seeding/migration helper (NEVER overwrites existing Firestore documents).
 */
export async function hydrateMissingRecordsNonDestructively(
  db: Firestore,
  state: AutopilotStoreState,
  knownBaselineSlugs: Set<string>
): Promise<{ createdSources: number; createdSettings: number; createdArticles: number; skippedExisting: number }> {
  let createdSources = 0;
  let createdSettings = 0;
  let createdArticles = 0;
  let skippedExisting = 0;

  const tryCreateOnly = async (docRef: FirebaseFirestore.DocumentReference, data: Record<string, unknown>) => {
    try {
      await docRef.create(data);
      return true;
    } catch (err: unknown) {
      const code = (err as { code?: number | string })?.code;
      if (code === 6 || String(code).toLowerCase().includes('already-exists')) {
        skippedExisting += 1;
        return false;
      }
      throw err;
    }
  };

  for (const src of state.sources) {
    const ref = db.collection(FIRESTORE_AI_COLLECTIONS.aiContentSources).doc(src.id);
    const created = await tryCreateOnly(ref, {
      ownerId: AUTHORIZED_OWNER_UID,
      ...src,
      updatedAt: FieldValue.serverTimestamp(),
    });
    if (created) createdSources += 1;
  }

  const settingsRef = db.collection(FIRESTORE_AI_COLLECTIONS.aiContentSettings).doc('autopilot-config');
  const settingsCreated = await tryCreateOnly(settingsRef, {
    ownerId: AUTHORIZED_OWNER_UID,
    automationEnabled: state.settings.automationEnabled,
    mode: state.settings.mode,
    weeklyAiLimit: state.settings.weeklyAiLimit ?? MAX_AI_WEEKLY_QUOTA,
    scheduleDays: state.settings.scheduleDays ?? ['Monday', 'Wednesday', 'Friday'],
    publishHourEt: state.settings.publishHourEt ?? 9,
    timezone: 'America/New_York',
    minQualityScore: Math.max(MIN_AI_PUBLISH_QUALITY_SCORE, state.settings.minQualityScore),
    publicDisplayDays: 10,
    hideBaselineArticles: true,
    requireApprovalForHighRisk: state.settings.requireApprovalForHighRisk,
    autoInternalLinking: state.settings.autoInternalLinking,
    categoryRotationIndex: state.settings.categoryRotationIndex ?? 0,
    lastRunAt: state.settings.lastRunAt,
    nextRunAt: state.settings.nextRunAt,
    lastRunStatus: state.settings.lastRunStatus,
    lastRunMessage: state.settings.lastRunMessage || 'Ready.',
    security: sanitizeAdminAutoLogoutSettings(state.settings.security ?? DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS),
    updatedAt: FieldValue.serverTimestamp(),
  });
  if (settingsCreated) createdSettings = 1;

  for (const draft of state.drafts) {
    const validated = validateContentArticleForWrite(draft, {
      existingDrafts: state.drafts,
      knownBaselineSlugs,
    });
    const contentRef = db.collection(FIRESTORE_AI_COLLECTIONS.contentArticles).doc(validated.id);
    const created = await tryCreateOnly(contentRef, serializeContentArticleForFirestore(validated));
    if (created) {
      createdArticles += 1;
      if (validated.status === 'Published' && validated.publishedAt) {
        const publicRec = buildAndValidatePublicArticleRecord(validated);
        if (publicRec.status === 'Published') {
          const publicRef = db.collection(FIRESTORE_AI_COLLECTIONS.publicArticles).doc(validated.id);
          await tryCreateOnly(publicRef, {
            ...publicRec,
            publishedAt: Timestamp.fromMillis(Date.parse(publicRec.publishedAt)),
            expiresAt: Timestamp.fromMillis(Date.parse(publicRec.expiresAt)),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }
    }
  }

  return { createdSources, createdSettings, createdArticles, skippedExisting };
}

export async function loadSecuritySettingsFromAdminFirestore(): Promise<AdminAutoLogoutSettings | null> {
  const db = getAdminFirestore();
  if (!db) return null;
  try {
    const snap = await db.collection(FIRESTORE_AI_COLLECTIONS.aiContentSettings).doc('autopilot-config').get();
    if (!snap.exists) return null;
    const data = snap.data() as { security?: unknown } | undefined;
    if (!data?.security) return null;
    return sanitizeAdminAutoLogoutSettings(data.security);
  } catch {
    return null;
  }
}

export async function saveSecuritySettingsToAdminFirestore(
  security: AdminAutoLogoutSettings
): Promise<boolean> {
  const db = getAdminFirestore();
  if (!db) return false;
  const ref = db.collection(FIRESTORE_AI_COLLECTIONS.aiContentSettings).doc('autopilot-config');
  await ref.set(
    {
      ownerId: AUTHORIZED_OWNER_UID,
      security: sanitizeAdminAutoLogoutSettings(security),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
  return true;
}

export async function loadAdminSessionsFromAdminFirestore(): Promise<
  import('./sessionManager.ts').AdminSessionRecord[] | null
> {
  const db = getAdminFirestore();
  if (!db) return null;
  try {
    const snap = await db
      .collection(FIRESTORE_AI_COLLECTIONS.adminSessions)
      .where('ownerUid', '==', AUTHORIZED_OWNER_UID)
      .limit(60)
      .get();
    return snap.docs.map((d) => d.data() as import('./sessionManager.ts').AdminSessionRecord);
  } catch {
    return null;
  }
}

export async function saveAdminSessionToAdminFirestore(
  session: import('./sessionManager.ts').AdminSessionRecord
): Promise<boolean> {
  const db = getAdminFirestore();
  if (!db) return false;
  await db
    .collection(FIRESTORE_AI_COLLECTIONS.adminSessions)
    .doc(session.sessionId)
    .set(
      {
        ...session,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  return true;
}

export async function saveAdminSecurityEventToAdminFirestore(
  event: import('../../src/utils/adminSessions.ts').AdminSecurityEvent
): Promise<boolean> {
  const db = getAdminFirestore();
  if (!db) return false;
  await db
    .collection(FIRESTORE_AI_COLLECTIONS.adminSecurityEvents)
    .doc(event.id)
    .set(
      {
        ownerId: AUTHORIZED_OWNER_UID,
        ...event,
      },
      { merge: true }
    );
  return true;
}

export type {
  AdminAutoLogoutSettings,
  AutopilotSource,
  AutopilotSettings,
  AutopilotExecutionLog,
  ResearchQueueItem,
};


/**
 * Creates only the autopilot settings document when it is missing.
 * Uses Firestore create() so an existing document is never overwritten.
 * Autopilot is always initialized paused and in Approval mode.
 */
export async function createMissingAutopilotSettingsDocument(
  settings: AutopilotSettings
): Promise<{ created: boolean }> {
  const db = getAdminFirestore();
  if (!db) throw new Error('Firebase Admin Firestore is not configured.');

  const ref = db
    .collection(FIRESTORE_AI_COLLECTIONS.aiContentSettings)
    .doc('autopilot-config');

  const payload = {
    ownerId: AUTHORIZED_OWNER_UID,
    automationEnabled: false,
    mode: 'Approval',
    weeklyAiLimit: settings.weeklyAiLimit ?? MAX_AI_WEEKLY_QUOTA,
    scheduleDays: settings.scheduleDays ?? ['Monday', 'Wednesday', 'Friday'],
    publishHourEt: settings.publishHourEt ?? 9,
    timezone: 'America/New_York',
    minQualityScore: Math.max(MIN_AI_PUBLISH_QUALITY_SCORE, settings.minQualityScore ?? MIN_AI_PUBLISH_QUALITY_SCORE),
    publicDisplayDays: 10,
    hideBaselineArticles: true,
    requireApprovalForHighRisk: settings.requireApprovalForHighRisk ?? true,
    autoInternalLinking: settings.autoInternalLinking ?? true,
    categoryRotationIndex: settings.categoryRotationIndex ?? 0,
    lastRunAt: settings.lastRunAt ?? null,
    nextRunAt: null,
    lastRunStatus: 'idle',
    lastRunMessage: 'Initialized safely. Autopilot remains paused pending owner review.',
    security: sanitizeAdminAutoLogoutSettings(settings.security ?? DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS),
    updatedAt: FieldValue.serverTimestamp(),
  };

  try {
    await ref.create(payload);
    return { created: true };
  } catch (err: unknown) {
    const code = (err as { code?: number | string })?.code;
    if (code === 6 || String(code).toLowerCase().includes('already-exists')) {
      return { created: false };
    }
    throw err;
  }
}

/**
 * Performs a read-only Firestore connectivity check. It never creates, updates, or deletes data.
 * Only returns whether the SDK can read the private autopilot settings document.
 */
export async function testAdminFirestoreRead(): Promise<{
  reachable: boolean;
  settingsDocumentExists?: boolean;
  error?: string;
}> {
  const db = getAdminFirestore();
  if (!db) {
    return {
      reachable: false,
      error: adminInitError || 'Firebase Admin SDK credentials are not configured or could not be initialized.',
    };
  }

  try {
    const snapshot = await db
      .collection(FIRESTORE_AI_COLLECTIONS.aiContentSettings)
      .doc('autopilot-config')
      .get();
    return { reachable: true, settingsDocumentExists: snapshot.exists };
  } catch (err: unknown) {
    const message = redactSensitiveText(err instanceof Error ? err.message : String(err));
    return { reachable: false, error: message.slice(0, 240) };
  }
}
