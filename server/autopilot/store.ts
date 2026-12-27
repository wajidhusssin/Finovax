import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getArchivedBaselineSeeds } from './baselineArchive.ts';
import {
  DEFAULT_PUBLISH_HOUR_ET,
  isArticleWithinDisplayWindow,
  MAX_PUBLIC_ARTICLE_AGE_DAYS,
} from './freshness.ts';
import {
  DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS,
  sanitizeAdminAutoLogoutSettings,
} from '../../src/utils/adminSecuritySettings.ts';
import { getAdminFirestore } from './firestoreStore.ts';
import { loadCompleteAutopilotStateFromFirestore, loadSettingsFromFirestore, migrateAutopilotStateCreateOnly } from './firestoreRepository.ts';
import { loadVersionedAutopilotSnapshot, saveVersionedAutopilotSnapshot } from './firestoreSnapshotRepository.ts';
import type {
  AutopilotArticleDraft,
  AutopilotExecutionLog,
  AutopilotSettings,
  AutopilotSource,
  AutopilotStoreState,
  ResearchQueueItem,
} from './types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_STORE_PATH = path.resolve(__dirname, '..', '..', 'server-data', 'autopilot-store.json');
const STORE_PATH = process.env.FINOVAX_AUTOPILOT_STORE_PATH?.trim()
  ? path.resolve(process.env.FINOVAX_AUTOPILOT_STORE_PATH.trim())
  : DEFAULT_STORE_PATH;
const STORAGE_DIR = path.dirname(STORE_PATH);

export const EXISTING_PUBLIC_ARTICLES_SEED: { title: string; slug: string; category: string }[] =
  getArchivedBaselineSeeds();

export const DEFAULT_US_FINANCIAL_SOURCES: AutopilotSource[] = [
  {
    id: 'cfpb-newsroom',
    name: 'CFPB Newsroom Feed',
    organization: 'Consumer Financial Protection Bureau (CFPB)',
    url: 'https://www.consumerfinance.gov/about-us/newsroom/feed/',
    type: 'rss',
    enabled: true,
    defaultCategory: 'Credit Cards',
    trustTier: 'official-gov',
    respectRobotsTxt: true,
    lastCheckedAt: null,
    lastStatus: 'never',
    lastError: null,
    itemsDiscoveredCount: 0,
  },
  {
    id: 'cfpb-federal-register',
    name: 'CFPB Rules & Notices (Federal Register API)',
    organization: 'Consumer Financial Protection Bureau (CFPB)',
    url: 'https://www.federalregister.gov/api/v1/documents.json?conditions%5Bagencies%5D%5B%5D=consumer-financial-protection-bureau&per_page=10',
    type: 'federal-register-json',
    enabled: true,
    defaultCategory: 'Personal Loans',
    trustTier: 'official-gov',
    respectRobotsTxt: true,
    lastCheckedAt: null,
    lastStatus: 'never',
    lastError: null,
    itemsDiscoveredCount: 0,
  },
  {
    id: 'federal-reserve-press',
    name: 'Federal Reserve Press Releases',
    organization: 'Board of Governors of the Federal Reserve System',
    url: 'https://www.federalreserve.gov/feeds/press_all.xml',
    type: 'rss',
    enabled: true,
    defaultCategory: 'Mortgages',
    trustTier: 'official-gov',
    respectRobotsTxt: true,
    lastCheckedAt: null,
    lastStatus: 'never',
    lastError: null,
    itemsDiscoveredCount: 0,
  },
  {
    id: 'fdic-rss',
    name: 'FDIC Press Releases & Consumer Updates',
    organization: 'Federal Deposit Insurance Corporation (FDIC)',
    url: 'https://www.fdic.gov/rss.xml',
    type: 'rss',
    enabled: true,
    defaultCategory: 'Banking and Savings',
    trustTier: 'official-gov',
    respectRobotsTxt: true,
    lastCheckedAt: null,
    lastStatus: 'never',
    lastError: null,
    itemsDiscoveredCount: 0,
  },
  {
    id: 'ftc-consumer-protection',
    name: 'FTC Consumer Protection Press Releases',
    organization: 'Federal Trade Commission (FTC)',
    url: 'https://www.ftc.gov/feeds/press-release-consumer-protection.xml',
    type: 'rss',
    enabled: true,
    defaultCategory: 'Credit Building',
    trustTier: 'official-gov',
    respectRobotsTxt: true,
    lastCheckedAt: null,
    lastStatus: 'never',
    lastError: null,
    itemsDiscoveredCount: 0,
  },
  {
    id: 'sec-press',
    name: 'SEC News & Press Releases',
    organization: 'U.S. Securities and Exchange Commission (SEC)',
    url: 'https://www.sec.gov/news/pressreleases.rss',
    type: 'rss',
    enabled: true,
    defaultCategory: 'Business Loans',
    trustTier: 'official-gov',
    respectRobotsTxt: true,
    lastCheckedAt: null,
    lastStatus: 'never',
    lastError: null,
    itemsDiscoveredCount: 0,
  },
  {
    id: 'ncua-federal-register',
    name: 'NCUA Regulatory Notices (Federal Register API)',
    organization: 'National Credit Union Administration (NCUA)',
    url: 'https://www.federalregister.gov/api/v1/documents.json?conditions%5Bagencies%5D%5B%5D=national-credit-union-administration&per_page=10',
    type: 'federal-register-json',
    enabled: true,
    defaultCategory: 'Banking and Savings',
    trustTier: 'official-gov',
    respectRobotsTxt: true,
    lastCheckedAt: null,
    lastStatus: 'never',
    lastError: null,
    itemsDiscoveredCount: 0,
  },
  {
    id: 'treasury-federal-register',
    name: 'U.S. Treasury Notices & Rules (Federal Register API)',
    organization: 'U.S. Department of the Treasury',
    url: 'https://www.federalregister.gov/api/v1/documents.json?conditions%5Bagencies%5D%5B%5D=treasury-department&per_page=10',
    type: 'federal-register-json',
    enabled: true,
    defaultCategory: 'Business Loans',
    trustTier: 'official-gov',
    respectRobotsTxt: true,
    lastCheckedAt: null,
    lastStatus: 'never',
    lastError: null,
    itemsDiscoveredCount: 0,
  },
  {
    id: 'treasury-fiscal-rates',
    name: 'Treasury Average Interest Rates API',
    organization: 'U.S. Department of the Treasury (Fiscal Data)',
    url: 'https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/avg_interest_rates?sort=-record_date&page[size]=5',
    type: 'treasury-fiscal-json',
    enabled: true,
    defaultCategory: 'Mortgages',
    trustTier: 'official-gov',
    respectRobotsTxt: true,
    lastCheckedAt: null,
    lastStatus: 'never',
    lastError: null,
    itemsDiscoveredCount: 0,
  },
  {
    id: 'federal-register-insurance',
    name: 'Federal Insurance Office Notices (Federal Register API)',
    organization: 'U.S. Treasury Federal Insurance Office',
    url: 'https://www.federalregister.gov/api/v1/documents.json?conditions%5Bterm%5D=insurance+consumer&per_page=8',
    type: 'federal-register-json',
    enabled: true,
    defaultCategory: 'Insurance',
    trustTier: 'official-gov',
    respectRobotsTxt: true,
    lastCheckedAt: null,
    lastStatus: 'never',
    lastError: null,
    itemsDiscoveredCount: 0,
  },
];

export const DEFAULT_AUTOPILOT_SETTINGS: AutopilotSettings = {
  automationEnabled: false,
  mode: 'Approval',
  intervalMinutes: 360,
  dailyPublishLimit: 1,
  weeklyPublishLimit: 3,
  weeklyAiLimit: 3,
  scheduleDays: ['Monday', 'Wednesday', 'Friday'],
  publishHourEt: DEFAULT_PUBLISH_HOUR_ET,
  preferredPublishHourUtc: 14,
  timezone: 'America/New_York',
  requireApprovalForHighRisk: true,
  autoInternalLinking: true,
  minQualityScore: 85,
  publicDisplayDays: MAX_PUBLIC_ARTICLE_AGE_DAYS,
  hideBaselineArticles: true,
  categoryRotationIndex: 0,
  maxTopicsPerRun: 12,
  maxDraftsPerRun: 1,
  lastRunAt: null,
  nextRunAt: null,
  lastRunStatus: 'idle',
  lastRunMessage:
    'Content Center ready. Mon/Wed/Fri 9:00 AM ET schedule, 85/100 quality gate, 10-day public window.',
  security: { ...DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS },
};

function buildInitialStore(): AutopilotStoreState {
  return {
    version: 1,
    sources: DEFAULT_US_FINANCIAL_SOURCES.map((s) => ({ ...s })),
    researchQueue: [],
    drafts: [],
    settings: { ...DEFAULT_AUTOPILOT_SETTINGS },
    logs: [],
    knownExternalArticles: EXISTING_PUBLIC_ARTICLES_SEED.map((a) => ({
      title: a.title,
      slug: a.slug,
    })),
    weeklyQuotas: {},
    schedulerLocks: {},
    pausedOfferIds: [],
    adminSessions: [],
    adminSecurityEvents: [],
  };
}

let memoryStore: AutopilotStoreState | null = null;
type AutopilotStorageMode = 'json' | 'firestore';
let activeStorageMode: AutopilotStorageMode | null = null;
let firestoreDb: ReturnType<typeof getAdminFirestore> = null;
let persistedFirestoreSnapshot: AutopilotStoreState | null = null;
let firestoreWriteQueue: Promise<void> = Promise.resolve();
// Fail closed after a durable write error. Shared mutable references may already
// contain the rejected mutation, so no later snapshot may be allowed to persist
// until the process restarts and rehydrates from the last committed Firestore state.
let firestorePersistenceFailure: Error | null = null;

function cloneStoreState(state: AutopilotStoreState): AutopilotStoreState {
  return JSON.parse(JSON.stringify(state)) as AutopilotStoreState;
}

/**
 * Must complete before routes are mounted or the scheduler starts. Firestore mode
 * is explicit and fails closed; it never falls back to the ephemeral JSON adapter.
 */
export async function initializeAutopilotStore(): Promise<AutopilotStoreState> {
  // A new process/startup hydration is the only supported recovery path after
  // a persistence failure; never clear this latch during normal request handling.
  firestorePersistenceFailure = null;
  firestoreWriteQueue = Promise.resolve();
  const configuredMode = process.env.FINOVAX_AUTOPILOT_STORAGE?.trim().toLowerCase();
  if (process.env.NODE_ENV === 'production' && !configuredMode) {
    throw new Error('Production startup requires FINOVAX_AUTOPILOT_STORAGE=firestore; JSON storage is limited to explicit local/test use.');
  }
  const requestedMode = (configuredMode || 'json').trim().toLowerCase();
  if (process.env.NODE_ENV === 'production' && requestedMode !== 'firestore') {
    throw new Error('Production cannot start with the ephemeral JSON autopilot store. Configure Firestore storage explicitly.');
  }
  if (requestedMode !== 'json' && requestedMode !== 'firestore') {
    throw new Error('FINOVAX_AUTOPILOT_STORAGE must be either "json" or "firestore".');
  }
  activeStorageMode = requestedMode;

  if (activeStorageMode === 'firestore') {
    const db = getAdminFirestore();
    if (!db) {
      throw new Error('Firestore storage was requested but Firebase Admin Firestore is not configured.');
    }
    try {
      let migrationSummary: { created: number; existing: number; tombstoned: number } | null = null;
      let legacyState: AutopilotStoreState | null = null;
      const migrationRequested = process.env.FINOVAX_AUTOPILOT_MIGRATE_JSON === 'true';
      if (migrationRequested) {
        if (!fs.existsSync(STORE_PATH)) {
          throw new Error('JSON migration was explicitly requested, but no legacy store file exists at the configured path.');
        }
        activeStorageMode = null;
        memoryStore = null;
        legacyState = cloneStoreState(loadAutopilotStore());
        activeStorageMode = 'firestore';
      }

      // Preflight the existing Firestore settings before any migration writes.
      const existingRemoteSettings = await loadSettingsFromFirestore(db);
      if (existingRemoteSettings &&
          (existingRemoteSettings.automationEnabled !== false || existingRemoteSettings.mode !== 'Approval')) {
        throw new Error('Firestore cutover is blocked until the owner settings are verified as Schedule Paused and Approval mode. No settings or records were changed.');
      }
      if (!existingRemoteSettings && !legacyState) {
        throw new Error('The owner autopilot settings document is missing or not owned by the configured owner. Initialize settings or run an explicitly approved create-only JSON migration before switching storage.');
      }

      if (legacyState) {
        if (!existingRemoteSettings &&
            (legacyState.settings.automationEnabled !== false || legacyState.settings.mode !== 'Approval')) {
          throw new Error('Legacy JSON settings are not Schedule Paused and Approval mode. Migration was blocked before any Firestore writes.');
        }
        migrationSummary = await migrateAutopilotStateCreateOnly(db, legacyState);
        console.info('FinovaX legacy migration completed (create-only):', migrationSummary);
      }

      const remoteSettings = existingRemoteSettings || await loadSettingsFromFirestore(db);
      if (!remoteSettings) {
        throw new Error('Firestore owner settings could not be verified after the migration preflight.');
      }
      const legacyHydrated = await loadCompleteAutopilotStateFromFirestore(db, buildInitialStore());
      const committedSnapshot = await loadVersionedAutopilotSnapshot(db);
      const hydrated = committedSnapshot ? {
        ...legacyHydrated,
        ...committedSnapshot,
      } : legacyHydrated;
      firestoreDb = db;
      memoryStore = hydrated;
      persistedFirestoreSnapshot = cloneStoreState(hydrated);
      return memoryStore;
    } catch (error) {
      firestoreDb = null;
      memoryStore = null;
      persistedFirestoreSnapshot = null;
      throw new Error(`Firestore autopilot hydration failed; refusing JSON fallback: ${error instanceof Error ? error.message : 'unknown storage error'}`);
    }
  }

  firestoreDb = null;
  persistedFirestoreSnapshot = null;
  memoryStore = null;
  return loadAutopilotStore();
}

/** Persist a mutation and resolve only after durable storage has committed. */
export function isAutopilotFirestoreMode(): boolean {
  return activeStorageMode === 'firestore';
}

export async function persistAutopilotStore(state: AutopilotStoreState): Promise<void> {
  if (activeStorageMode !== 'firestore') {
    saveAutopilotStore(state);
    return;
  }
  if (!firestoreDb || !persistedFirestoreSnapshot) {
    throw new Error('Firestore autopilot storage has not been initialized.');
  }
  if (firestorePersistenceFailure) {
    throw new Error(
      'Firestore autopilot writes are blocked after a previous durable-write failure. Restart the service to rehydrate the last committed state before retrying.'
    );
  }

  const snapshot = cloneStoreState(state);
  const operation = firestoreWriteQueue.then(async () => {
    if (firestorePersistenceFailure) {
      throw new Error(
        'Firestore autopilot writes are blocked after a previous durable-write failure. Restart the service to rehydrate the last committed state before retrying.'
      );
    }
    await saveVersionedAutopilotSnapshot(firestoreDb!, snapshot);
    persistedFirestoreSnapshot = cloneStoreState(snapshot);
  });
  firestoreWriteQueue = operation.catch((error: unknown) => {
    // Shared in-memory references may already include this failed mutation.
    // Latch the failure before the next queued operation can take its snapshot
    // to Firestore. Restart/hydration is required to restore a known-good state.
    firestorePersistenceFailure ??=
      error instanceof Error ? error : new Error('Unknown Firestore durable-write failure.');
  });
  try {
    await operation;
  } catch (error) {
    throw error;
  }
}

export function loadAutopilotStore(): AutopilotStoreState {
  if (memoryStore) return memoryStore;
  if (activeStorageMode === 'firestore') {
    throw new Error('Firestore autopilot storage must be initialized before accessing the store.');
  }
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AutopilotStoreState>;
      const initial = buildInitialStore();
      memoryStore = {
        version: 1,
        sources:
          Array.isArray(parsed.sources) && parsed.sources.length > 0
            ? parsed.sources
            : initial.sources,
        researchQueue: Array.isArray(parsed.researchQueue) ? parsed.researchQueue : [],
        drafts: Array.isArray(parsed.drafts) ? parsed.drafts : [],
        settings: {
          ...initial.settings,
          ...(parsed.settings || {}),
          minQualityScore: Math.max(85, Number(parsed.settings?.minQualityScore ?? 85)),
          weeklyAiLimit: Math.min(3, Math.max(1, Number(parsed.settings?.weeklyAiLimit ?? 3))),
          publicDisplayDays: MAX_PUBLIC_ARTICLE_AGE_DAYS,
          hideBaselineArticles: true,
          security: sanitizeAdminAutoLogoutSettings(parsed.settings?.security),
        },
        logs: Array.isArray(parsed.logs) ? parsed.logs : [],
        knownExternalArticles:
          Array.isArray(parsed.knownExternalArticles) && parsed.knownExternalArticles.length > 0
            ? parsed.knownExternalArticles
            : initial.knownExternalArticles,
        weeklyQuotas: parsed.weeklyQuotas && typeof parsed.weeklyQuotas === 'object' ? parsed.weeklyQuotas : {},
        schedulerLocks:
          parsed.schedulerLocks && typeof parsed.schedulerLocks === 'object' ? parsed.schedulerLocks : {},
        pausedOfferIds: Array.isArray(parsed.pausedOfferIds) ? parsed.pausedOfferIds : [],
        adminSessions: Array.isArray(parsed.adminSessions) ? parsed.adminSessions : [],
        adminSecurityEvents: Array.isArray(parsed.adminSecurityEvents) ? parsed.adminSecurityEvents : [],
      };
      return memoryStore;
    }
  } catch (err) {
    console.error('Failed to load autopilot store, initializing fresh state:', err);
  }

  memoryStore = buildInitialStore();
  saveAutopilotStore(memoryStore);
  return memoryStore;
}

export function saveAutopilotStore(state: AutopilotStoreState): void {
  memoryStore = state;
  // SessionManager uses this synchronous compatibility API. Its session and
  // security-event mutations have dedicated Admin Firestore writers; never
  // create a misleading ephemeral JSON copy while Firestore is authoritative.
  if (activeStorageMode === 'firestore') return;
  try {
    if (!fs.existsSync(STORAGE_DIR)) {
      fs.mkdirSync(STORAGE_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.error('Failed to persist autopilot store:', err);
  }
}

export function appendExecutionLog(
  state: AutopilotStoreState,
  log: AutopilotExecutionLog
): void {
  state.logs = [log, ...state.logs].slice(0, 120);
}

/**
 * Private Owner helper returning ALL published articles regardless of age (including > 10 days expired).
 */
export function getAllPublishedOwnerArticles(): AutopilotArticleDraft[] {
  const store = loadAutopilotStore();
  return store.drafts
    .filter((d) => d.status === 'Published')
    .sort((a, b) => (b.publishedAt || b.updatedAt).localeCompare(a.publishedAt || a.updatedAt));
}

/**
 * Public-safe accessor returning ONLY published articles strictly within the latest 10 days.
 */
export function getFreshPublicArticles(
  days: number = MAX_PUBLIC_ARTICLE_AGE_DAYS,
  nowMs: number = Date.now()
): AutopilotArticleDraft[] {
  return getAllPublishedOwnerArticles().filter((d) =>
    isArticleWithinDisplayWindow(d.publishedAt, nowMs, days)
  );
}

/**
 * Alias used by public routes & sitemap to enforce the 10-day display policy everywhere.
 */
export function getPublishedAutopilotArticles(): AutopilotArticleDraft[] {
  return getFreshPublicArticles(MAX_PUBLIC_ARTICLE_AGE_DAYS);
}

export function getPublishedAutopilotArticleBySlug(slug: string): AutopilotArticleDraft | undefined {
  const clean = slug.trim().toLowerCase();
  return getFreshPublicArticles(MAX_PUBLIC_ARTICLE_AGE_DAYS).find(
    (d) => d.slug.toLowerCase() === clean
  );
}

export function countPublishedInWindow(
  drafts: AutopilotArticleDraft[],
  hours: number
): number {
  const cutoffMs = Date.now() - hours * 60 * 60 * 1000;
  return drafts.filter((d) => {
    if (d.status !== 'Published' || !d.publishedAt) return false;
    const ms = Date.parse(d.publishedAt);
    return Number.isFinite(ms) && ms >= cutoffMs;
  }).length;
}

export function findResearchItemById(
  state: AutopilotStoreState,
  id: string
): ResearchQueueItem | undefined {
  return state.researchQueue.find((item) => item.id === id);
}
