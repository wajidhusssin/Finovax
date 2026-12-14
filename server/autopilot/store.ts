import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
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
const STORAGE_DIR = path.resolve(__dirname, '..', '..', 'server-data');
const STORE_PATH = path.join(STORAGE_DIR, 'autopilot-store.json');

export const EXISTING_PUBLIC_ARTICLES_SEED: { title: string; slug: string; category: string }[] = [
  {
    title: 'APR vs. Interest Rate: Why Both Numbers Matter on U.S. Personal and Auto Loans',
    slug: 'apr-vs-interest-rate-us-loans',
    category: 'Personal Loans',
  },
  {
    title: 'Five Common Credit Utilization Myths When Opening or Closing Credit Cards',
    slug: 'credit-utilization-myths-us-cards',
    category: 'Credit Building',
  },
  {
    title: 'FDIC vs. NCUA Insurance: What to Check Before Opening a Checking or Savings Account',
    slug: 'fdic-ncua-checking-savings-checklist',
    category: 'Banking and Savings',
  },
  {
    title: '48 vs. 60 vs. 72 vs. 84 Months: How Auto Loan Term Length Changes Total Cost',
    slug: 'auto-loan-term-length-trap',
    category: 'Auto Loans',
  },
  {
    title: 'How to Evaluate Auto and Homeowners Insurance Deductibles Without Underinsuring',
    slug: 'evaluating-insurance-deductibles',
    category: 'Insurance',
  },
  {
    title: 'What Lenders Check Before Extending a Small Business Term Loan or Line of Credit',
    slug: 'preparing-small-business-financing-packet',
    category: 'Business Loans',
  },
];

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
];

export const DEFAULT_AUTOPILOT_SETTINGS: AutopilotSettings = {
  automationEnabled: false,
  mode: 'Approval',
  intervalMinutes: 360,
  dailyPublishLimit: 2,
  weeklyPublishLimit: 7,
  preferredPublishHourUtc: 14,
  timezone: 'America/New_York',
  requireApprovalForHighRisk: true,
  autoInternalLinking: true,
  minQualityScore: 78,
  maxTopicsPerRun: 12,
  maxDraftsPerRun: 2,
  lastRunAt: null,
  nextRunAt: null,
  lastRunStatus: 'idle',
  lastRunMessage: 'Autopilot ready. Default publishing mode is Approval (owner review required).',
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
  };
}

let memoryStore: AutopilotStoreState | null = null;

export function loadAutopilotStore(): AutopilotStoreState {
  if (memoryStore) return memoryStore;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AutopilotStoreState>;
      const initial = buildInitialStore();
      memoryStore = {
        version: 1,
        sources: Array.isArray(parsed.sources) && parsed.sources.length > 0 ? parsed.sources : initial.sources,
        researchQueue: Array.isArray(parsed.researchQueue) ? parsed.researchQueue : [],
        drafts: Array.isArray(parsed.drafts) ? parsed.drafts : [],
        settings: {
          ...initial.settings,
          ...(parsed.settings || {}),
        },
        logs: Array.isArray(parsed.logs) ? parsed.logs : [],
        knownExternalArticles:
          Array.isArray(parsed.knownExternalArticles) && parsed.knownExternalArticles.length > 0
            ? parsed.knownExternalArticles
            : initial.knownExternalArticles,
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

export function getPublishedAutopilotArticles(): AutopilotArticleDraft[] {
  const store = loadAutopilotStore();
  return store.drafts
    .filter((d) => d.status === 'Published')
    .sort((a, b) => (b.publishedAt || b.updatedAt).localeCompare(a.publishedAt || a.updatedAt));
}

export function getPublishedAutopilotArticleBySlug(slug: string): AutopilotArticleDraft | undefined {
  const clean = slug.trim().toLowerCase();
  return getPublishedAutopilotArticles().find((d) => d.slug.toLowerCase() === clean);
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
