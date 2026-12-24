import type { AdminAutoLogoutSettings } from '../../src/utils/adminSecuritySettings.ts';
import type { AdminSecurityEvent } from '../../src/utils/adminSessions.ts';
import type { AdminSessionRecord } from './sessionManager.ts';

export type { AdminAutoLogoutSettings, AdminSecurityEvent, AdminSessionRecord };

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

export type ArticleSourceType = 'ai' | 'manual';

export type ArticleLifecycleStatus =
  | 'Draft'
  | 'Awaiting Approval'
  | 'Approved'
  | 'Scheduled'
  | 'Published'
  | 'Rejected';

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
  sourceUrlHash?: string;
  publishedAt: string;
  headline: string;
  summarySnippet: string;
  suggestedCategory: FinancialCategoryLabel;
  status: 'queued' | 'researching' | 'drafted' | 'duplicate-skipped' | 'failed' | 'rejected-irrelevant';
  similarityScore: number;
  duplicateOfTitle: string | null;
  draftId: string | null;
  error: string | null;
  discoveredAt: string;
  relevanceScore?: number;
  rejectionReason?: string | null;
  sourceReliabilityTier?: 'official-gov' | 'reputable-us-media';
  isConsumerRelevant?: boolean;
  freshnessStatus?: 'fresh' | 'aging' | 'stale' | 'unknown';
  freshnessDays?: number | null;
  researchNotes?: string | null;
  retryCount?: number;
  nextRetryAt?: string | null;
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

export interface QualityPillarScore {
  id: string;
  label: string;
  score: number;
  maxScore: number;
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
  pillarScores?: QualityPillarScore[];
  warnings: string[];
  blockingIssues: string[];
}

export interface AutopilotArticleFaq {
  question: string;
  answer: string;
}

export interface ArticleHeadingNode {
  level: 'H1' | 'H2' | 'H3';
  text: string;
}

export type ArticleSearchIntent =
  | 'informational'
  | 'commercial-investigation'
  | 'comparison'
  | 'transactional-education';

export interface ArticleSeoMetadata {
  searchIntent?: ArticleSearchIntent;
  primaryKeyword?: string;
  secondaryKeywords?: string[];
  semanticTerms?: string[];
  canonicalPath?: string;
  headingOutline?: ArticleHeadingNode[];
  faqSchemaEligible?: boolean;
  articleSchemaEligible?: boolean;
  imageRecommendation?: string | null;
}

export interface ArticleOfferMeta {
  linkedOfferId?: string | null;
  providerName: string;
  productName: string;
  companyUrl: string;
  offerLandingUrl: string;
  affiliateTrackingUrl: string | null;
  offerExpiresAt?: string | null;
  ctaLabel: string;
  disclosureText: string;
  offerExpiredOrPaused?: boolean;
}

export interface AutopilotArticleDraft {
  id: string;
  sourceType?: ArticleSourceType;
  researchItemId: string | null;
  firestoreArticleId: string | null;
  slug: string;
  canonicalPath?: string;
  title: string;
  seoTitle: string;
  seoDescription: string;
  keywords: string[];
  tags?: string[];
  seoMetadata?: ArticleSeoMetadata;
  categoryLabel: FinancialCategoryLabel;
  categorySlug: FinancialCategorySlug;
  readTime: string;
  excerpt: string;
  bodyMarkdown: string;
  keyTakeaways: string[];
  faqs: AutopilotArticleFaq[];
  sourceReferences: SourceReference[];
  internalLinks: InternalLinkSuggestion[];
  offerMeta?: ArticleOfferMeta | null;
  qualityCheck: QualityCheckResult;
  status: ArticleLifecycleStatus;
  modeCreated: PublishingMode;
  scheduleSlotKey?: string | null;
  scheduledFor: string | null;
  publishedAt: string | null;
  expiresAt?: string | null;
  sourcePublishedAt: string | null;
  sourceUrlHash?: string | null;
  reviewerName?: string;
  reviewerRole?: string;
  lastReviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  firestoreSyncedAt: string | null;
  autoPublished: boolean;
  failureNote: string | null;
}

export interface PublicArticleRecord {
  id: string;
  sourceType: ArticleSourceType;
  slug: string;
  canonicalPath?: string;
  title: string;
  seoTitle: string;
  seoDescription: string;
  tags?: string[];
  seoMetadata?: ArticleSeoMetadata;
  categoryLabel: FinancialCategoryLabel;
  categorySlug: FinancialCategorySlug;
  readTime: string;
  authorName: string;
  authorRole: string;
  reviewerName?: string;
  reviewerRole?: string;
  lastReviewedAt?: string;
  excerpt: string;
  bodyMarkdown: string;
  keyTakeaways: string[];
  faqs: AutopilotArticleFaq[];
  sourceReferences: SourceReference[];
  internalLinks?: InternalLinkSuggestion[];
  offerMeta?: ArticleOfferMeta | null;
  status: 'Published' | 'Expired';
  publishedAt: string;
  expiresAt: string;
  updatedAt: string;
}

export interface SchedulerLockRecord {
  ownerId: string;
  slotKey: string;
  leaseId: string;
  status: 'running' | 'completed' | 'failed';
  outcome: 'pending' | 'published' | 'awaiting-approval' | 'skipped-quota' | 'failed';
  articleId: string | null;
  attemptCount: number;
  leaseExpiresAt: string;
  updatedAt: string;
}

export interface WeeklyQuotaRecord {
  ownerId: string;
  isoWeekKey: string;
  aiPublishedCount: number;
  updatedAt: string;
}

export interface CategoryCoverageMetric {
  categoryLabel: FinancialCategoryLabel;
  categorySlug: FinancialCategorySlug;
  totalArticles: number;
  freshPublicCount: number;
  lastPublishedAt: string | null;
}

export interface AutopilotSettings {
  automationEnabled: boolean;
  mode: PublishingMode;
  intervalMinutes: number;
  dailyPublishLimit: number;
  weeklyPublishLimit: number;
  weeklyAiLimit?: number;
  scheduleDays?: ('Monday' | 'Wednesday' | 'Friday')[];
  publishHourEt?: number;
  preferredPublishHourUtc: number;
  timezone: string;
  requireApprovalForHighRisk: boolean;
  autoInternalLinking: boolean;
  minQualityScore: number;
  publicDisplayDays?: number;
  hideBaselineArticles?: boolean;
  categoryRotationIndex?: number;
  maxTopicsPerRun: number;
  maxDraftsPerRun: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastRunStatus: 'idle' | 'running' | 'success' | 'partial' | 'failed';
  lastRunMessage: string | null;
  security?: AdminAutoLogoutSettings;
}

export interface AutopilotExecutionLog {
  id: string;
  startedAt: string;
  finishedAt: string;
  trigger: 'manual' | 'scheduled' | 'item-action' | 'manual-publish' | 'expiry-sync' | 'offer-builder';
  status: 'success' | 'partial' | 'failed' | 'skipped';
  sourcesChecked: number;
  topicsDiscovered: number;
  articlesResearched: number;
  draftsGenerated: number;
  autoPublishedCount: number;
  manualPublishedCount?: number;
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
  weeklyQuotas?: Record<string, WeeklyQuotaRecord>;
  schedulerLocks?: Record<string, SchedulerLockRecord>;
  pausedOfferIds?: string[];
  adminSessions?: AdminSessionRecord[];
  adminSecurityEvents?: AdminSecurityEvent[];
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

export const CATEGORY_SLUG_TO_LABEL: Record<FinancialCategorySlug, FinancialCategoryLabel> = {
  'personal-loans': 'Personal Loans',
  'credit-cards': 'Credit Cards',
  'business-loans': 'Business Loans',
  mortgages: 'Mortgages',
  'auto-loans': 'Auto Loans',
  insurance: 'Insurance',
  'credit-building': 'Credit Building',
  'banking-savings': 'Banking and Savings',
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

export const VALID_CATEGORY_SLUGS: FinancialCategorySlug[] = [
  'personal-loans',
  'credit-cards',
  'business-loans',
  'mortgages',
  'auto-loans',
  'insurance',
  'credit-building',
  'banking-savings',
];
