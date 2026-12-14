export type FinancialCategoryLabel =
  | 'Personal Loans'
  | 'Credit Cards'
  | 'Business Loans'
  | 'Mortgages'
  | 'Auto Loans'
  | 'Insurance'
  | 'Credit Building'
  | 'Banking and Savings';

export type FinancialCategorySlug =
  | 'personal-loans'
  | 'credit-cards'
  | 'business-loans'
  | 'mortgages'
  | 'auto-loans'
  | 'insurance'
  | 'credit-building'
  | 'banking-savings';

export type SourceFeedType = 'rss' | 'atom' | 'federal-register-json' | 'treasury-fiscal-json';

export type PublishingMode = 'Manual' | 'Approval' | 'Controlled Auto-Publish';

export interface AutopilotSource {
  id: string;
  name: string;
  organization: string;
  url: string;
  type: SourceFeedType;
  enabled: boolean;
  defaultCategory: FinancialCategoryLabel;
  trustTier: 'official-gov' | 'reputable-us-media';
  respectRobotsTxt: boolean;
  lastCheckedAt: string | null;
  lastStatus: 'ok' | 'error' | 'never';
  lastError: string | null;
  itemsDiscoveredCount: number;
}

export interface ResearchQueueItem {
  id: string;
  sourceId: string;
  sourceName: string;
  sourceOrg: string;
  sourceUrl: string;
  publishedAt: string;
  headline: string;
  summarySnippet: string;
  suggestedCategory: FinancialCategoryLabel;
  status: 'queued' | 'researching' | 'drafted' | 'duplicate-skipped' | 'failed';
  similarityScore: number;
  duplicateOfTitle: string | null;
  draftId: string | null;
  error: string | null;
  discoveredAt: string;
}

export interface SourceReference {
  title: string;
  publisher: string;
  url: string;
  publishedAt: string;
}

export interface InternalLinkSuggestion {
  label: string;
  targetPath: string;
  reason: string;
}

export interface QualityCheckResult {
  overallScore: number;
  passed: boolean;
  riskLevel: 'low' | 'medium' | 'high';
  requiresOwnerApproval: boolean;
  summary: string;
  checks: {
    id: string;
    label: string;
    passed: boolean;
    detail: string;
  }[];
  warnings: string[];
  blockingIssues: string[];
}

export interface AutopilotArticleFaq {
  question: string;
  answer: string;
}

export interface AutopilotArticleDraft {
  id: string;
  researchItemId: string | null;
  firestoreArticleId: string | null;
  slug: string;
  title: string;
  seoTitle: string;
  seoDescription: string;
  keywords: string[];
  categoryLabel: FinancialCategoryLabel;
  categorySlug: FinancialCategorySlug;
  readTime: string;
  excerpt: string;
  bodyMarkdown: string;
  keyTakeaways: string[];
  faqs: AutopilotArticleFaq[];
  sourceReferences: SourceReference[];
  internalLinks: InternalLinkSuggestion[];
  qualityCheck: QualityCheckResult;
  status: 'Draft' | 'Awaiting Approval' | 'Approved' | 'Published' | 'Rejected';
  modeCreated: PublishingMode;
  scheduledFor: string | null;
  publishedAt: string | null;
  sourcePublishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  firestoreSyncedAt: string | null;
  autoPublished: boolean;
  failureNote: string | null;
}

export interface AutopilotSettings {
  automationEnabled: boolean;
  mode: PublishingMode;
  intervalMinutes: number;
  dailyPublishLimit: number;
  weeklyPublishLimit: number;
  preferredPublishHourUtc: number;
  timezone: string;
  requireApprovalForHighRisk: boolean;
  autoInternalLinking: boolean;
  minQualityScore: number;
  maxTopicsPerRun: number;
  maxDraftsPerRun: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastRunStatus: 'idle' | 'running' | 'success' | 'partial' | 'failed';
  lastRunMessage: string | null;
}

export interface AutopilotExecutionLog {
  id: string;
  startedAt: string;
  finishedAt: string;
  trigger: 'manual' | 'scheduled' | 'item-action';
  status: 'success' | 'partial' | 'failed' | 'skipped';
  sourcesChecked: number;
  topicsDiscovered: number;
  articlesResearched: number;
  draftsGenerated: number;
  autoPublishedCount: number;
  duplicatesSkipped: number;
  failedJobsCount: number;
  message: string;
  errors: string[];
}

export interface AutopilotStoreState {
  version: number;
  sources: AutopilotSource[];
  researchQueue: ResearchQueueItem[];
  drafts: AutopilotArticleDraft[];
  settings: AutopilotSettings;
  logs: AutopilotExecutionLog[];
  knownExternalArticles: { title: string; slug: string }[];
}

export const CATEGORY_LABEL_TO_SLUG: Record<FinancialCategoryLabel, FinancialCategorySlug> = {
  'Personal Loans': 'personal-loans',
  'Credit Cards': 'credit-cards',
  'Business Loans': 'business-loans',
  Mortgages: 'mortgages',
  'Auto Loans': 'auto-loans',
  Insurance: 'insurance',
  'Credit Building': 'credit-building',
  'Banking and Savings': 'banking-savings',
};

export const VALID_FINANCIAL_CATEGORIES: FinancialCategoryLabel[] = [
  'Personal Loans',
  'Credit Cards',
  'Business Loans',
  'Mortgages',
  'Auto Loans',
  'Insurance',
  'Credit Building',
  'Banking and Savings',
];
