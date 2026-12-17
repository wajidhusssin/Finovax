import { getFirebaseInstances } from './firebase/firebaseClient';
import { getFirebaseConfigStatus } from './firebase/firebaseConfig';
import { ArticleOfferMeta, BlogArticle, ProductCategorySlug } from '../types';
import { ManagedOffer } from '../types/dashboard';
import {
  isArticleFreshForPublicDisplay,
  MAX_PUBLIC_ARTICLE_AGE_DAYS,
} from '../utils/articleFreshness';

export type { ArticleOfferMeta };

export type FinancialCategoryLabel =
  | 'Personal Loans'
  | 'Credit Cards'
  | 'Business Loans'
  | 'Mortgages'
  | 'Auto Loans'
  | 'Insurance'
  | 'Credit Building'
  | 'Banking and Savings';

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
  pillarScores?: {
    id: string;
    label: string;
    score: number;
    maxScore: number;
  }[];
  warnings: string[];
  blockingIssues: string[];
}

export interface AutopilotArticleDraft {
  id: string;
  researchItemId: string | null;
  firestoreArticleId: string | null;
  slug: string;
  canonicalPath?: string;
  title: string;
  seoTitle: string;
  seoDescription: string;
  keywords: string[];
  tags?: string[];
  seoMetadata?: BlogArticle['seoMetadata'];
  categoryLabel: FinancialCategoryLabel;
  categorySlug: ProductCategorySlug;
  readTime: string;
  excerpt: string;
  bodyMarkdown: string;
  keyTakeaways: string[];
  faqs: { question: string; answer: string }[];
  sourceReferences: SourceReference[];
  internalLinks: InternalLinkSuggestion[];
  offerMeta?: ArticleOfferMeta | null;
  qualityCheck: QualityCheckResult;
  sourceType?: 'ai' | 'manual';
  status: 'Draft' | 'Awaiting Approval' | 'Approved' | 'Published' | 'Rejected';
  modeCreated: PublishingMode;
  scheduledFor: string | null;
  scheduleSlotKey?: string | null;
  publishedAt: string | null;
  expiresAt?: string | null;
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
  weeklyAiLimit?: number;
  scheduleDays?: ('Monday' | 'Wednesday' | 'Friday')[];
  publishHourEt?: number;
  preferredPublishHourUtc: number;
  timezone: string;
  publicDisplayDays?: number;
  hideBaselineArticles?: boolean;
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

export interface CategoryCoverageMetric {
  categoryLabel: FinancialCategoryLabel;
  categorySlug: ProductCategorySlug;
  totalArticles?: number;
  publishedCount?: number;
  freshPublicCount: number;
  lastPublishedAt: string | null;
}

export interface AutopilotOverviewResponse {
  ok: boolean;
  aiConfigured: boolean;
  adminSdkConfigured?: boolean;
  schedulerRunning: boolean;
  archivedBaselineCount?: number;
  pausedOfferIds?: string[];
  nextScheduledSlot?: {
    slotKey: string;
    scheduledAtIso: string;
  };
  weeklyAiQuota?: {
    isoWeekKey: string;
    aiPublishedCount: number;
    limit: number;
  };
  categoryCoverage?: CategoryCoverageMetric[];
  metrics: {
    sourcesMonitored: number;
    totalSources: number;
    newTopicsDiscovered: number;
    articlesResearched: number;
    draftsGenerated: number;
    awaitingApproval: number;
    articlesPublished: number;
    freshPublicCount?: number;
    expiredHiddenCount?: number;
    publishedToday: number;
    publishedThisWeek: number;
    failedJobs: number;
    lastAutomationRun: string | null;
    nextScheduledRun: string | null;
  };
  settings: AutopilotSettings;
  sources: AutopilotSource[];
  researchQueue: ResearchQueueItem[];
  drafts: AutopilotArticleDraft[];
  logs: AutopilotExecutionLog[];
}

export interface PublicPublishedAutopilotArticle extends BlogArticle {
  publishedAt?: string | null;
  expiresAt?: string | null;
  updatedAt?: string;
  bodyMarkdown?: string;
  sourceReferences?: SourceReference[];
}

async function buildOwnerAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  const firebaseConfigured = getFirebaseConfigStatus().configured;
  if (firebaseConfigured) {
    const user = getFirebaseInstances()?.auth.currentUser;
    if (user) {
      const token = await user.getIdToken();
      headers.Authorization = `Bearer ${token}`;
    }
  } else {
    headers['x-finovax-demo-owner'] = 'true';
  }

  return headers;
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const authHeaders = await buildOwnerAuthHeaders();
  const resp = await fetch(path, {
    ...init,
    headers: {
      ...authHeaders,
      ...(init?.headers || {}),
    },
  });
  const data = (await resp.json()) as T & { ok?: boolean; error?: string };
  if (!resp.ok) {
    throw new Error(data.error || `Request failed (${resp.status})`);
  }
  return data;
}

export function fetchAutopilotOverview(): Promise<AutopilotOverviewResponse> {
  return apiRequest<AutopilotOverviewResponse>('/api/autopilot/overview');
}

export async function fetchArchivedBaselineArticles(): Promise<BlogArticle[]> {
  const data = await apiRequest<{ ok: boolean; articles: BlogArticle[] }>(
    '/api/autopilot/archived-baseline'
  );
  return Array.isArray(data.articles) ? data.articles : [];
}

export function syncKnownArticlesWithAutopilot(
  articles: { title: string; slug: string }[]
): Promise<{ ok: boolean; count: number }> {
  return apiRequest('/api/autopilot/sync-known-articles', {
    method: 'POST',
    body: JSON.stringify({ articles }),
  });
}

export function runAutopilotCycleRequest(options: {
  discoverOnly?: boolean;
  maxDrafts?: number;
}): Promise<{ ok: boolean; log: AutopilotExecutionLog; aiConfigured: boolean }> {
  return apiRequest('/api/autopilot/run', {
    method: 'POST',
    body: JSON.stringify(options),
  });
}

export function generateDraftForResearchItem(
  itemId: string
): Promise<{ ok: boolean; draft: AutopilotArticleDraft }> {
  return apiRequest(`/api/autopilot/research/${encodeURIComponent(itemId)}/generate`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function generateOfferArticleRequest(input: {
  linkedOfferId?: string | null;
  providerName: string;
  productName: string;
  categoryLabel?: FinancialCategoryLabel;
  companyUrl: string;
  offerLandingUrl: string;
  affiliateTrackingUrl: string;
  offerExpiresAt?: string | null;
  targetAudienceHint?: string;
  notes?: string;
}): Promise<{ ok: boolean; draft: AutopilotArticleDraft }> {
  return apiRequest('/api/autopilot/offer-articles/generate', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function createManualArticleRequest(input: {
  title: string;
  slug?: string;
  categoryLabel: FinancialCategoryLabel;
  excerpt: string;
  bodyMarkdown: string;
  seoTitle?: string;
  seoDescription?: string;
  keywords?: string[];
  keyTakeaways?: string[];
  sourceReferences?: SourceReference[];
  offerMeta?: ArticleOfferMeta | null;
  publishNow: boolean;
}): Promise<{ ok: boolean; draft: AutopilotArticleDraft }> {
  return apiRequest('/api/autopilot/manual-articles', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function syncOfferStatesWithAutopilot(
  offers: ManagedOffer[]
): Promise<{ ok: boolean; pausedOfferIds: string[]; updatedDraftCount: number }> {
  const pausedOfferIds = offers
    .filter((o) => o.status !== 'Active')
    .map((o) => o.id);
  return apiRequest('/api/autopilot/offer-states/sync', {
    method: 'POST',
    body: JSON.stringify({ pausedOfferIds }),
  });
}

export function createAutopilotSource(input: {
  name: string;
  organization: string;
  url: string;
  type: SourceFeedType;
  defaultCategory: FinancialCategoryLabel;
  enabled: boolean;
  respectRobotsTxt: boolean;
}): Promise<{ ok: boolean; source: AutopilotSource }> {
  return apiRequest('/api/autopilot/sources', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateAutopilotSource(
  id: string,
  updates: Partial<AutopilotSource>
): Promise<{ ok: boolean; source: AutopilotSource }> {
  return apiRequest(`/api/autopilot/sources/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
}

export function testAutopilotSource(
  id: string
): Promise<{ ok: boolean; source: AutopilotSource; itemCount: number }> {
  return apiRequest(`/api/autopilot/sources/${encodeURIComponent(id)}/test`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function deleteAutopilotSource(id: string): Promise<{ ok: boolean }> {
  return apiRequest(`/api/autopilot/sources/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function updateAutopilotDraft(
  id: string,
  updates: Partial<AutopilotArticleDraft>
): Promise<{ ok: boolean; draft: AutopilotArticleDraft }> {
  return apiRequest(`/api/autopilot/drafts/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
}

export function publishAutopilotDraftRequest(
  id: string,
  ownerOverride = false
): Promise<{ ok: boolean; draft: AutopilotArticleDraft }> {
  return apiRequest(`/api/autopilot/drafts/${encodeURIComponent(id)}/publish`, {
    method: 'POST',
    body: JSON.stringify({ ownerOverride }),
  });
}

export function deleteAutopilotDraftRequest(id: string): Promise<{ ok: boolean }> {
  return apiRequest(`/api/autopilot/drafts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function updateAutopilotSettings(
  updates: Partial<AutopilotSettings>
): Promise<{ ok: boolean; settings: AutopilotSettings }> {
  return apiRequest('/api/autopilot/settings', {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
}

export async function fetchPublicPublishedAutopilotArticles(): Promise<
  PublicPublishedAutopilotArticle[]
> {
  try {
    const resp = await fetch('/api/public/published');
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      ok?: boolean;
      articles?: {
        id: string;
        sourceType?: 'ai' | 'manual';
        slug: string;
        canonicalPath?: string;
        title: string;
        seoTitle: string;
        seoDescription: string;
        tags?: string[];
        seoMetadata?: BlogArticle['seoMetadata'];
        categorySlug: ProductCategorySlug;
        categoryLabel: string;
        readTime: string;
        authorName: string;
        authorRole: string;
        reviewerName?: string;
        reviewerRole?: string;
        lastReviewedAt?: string;
        excerpt: string;
        bodyMarkdown: string;
        keyTakeaways: string[];
        faqs: { question: string; answer: string }[];
        sourceReferences: SourceReference[];
        internalLinks?: InternalLinkSuggestion[];
        offerMeta?: ArticleOfferMeta | null;
        publishedAt: string | null;
        expiresAt?: string | null;
        updatedAt: string;
      }[];
    };
    if (!data.ok || !Array.isArray(data.articles)) return [];

    const nowMs = Date.now();
    return data.articles
      .filter((a) => isArticleFreshForPublicDisplay(a.publishedAt, nowMs, MAX_PUBLIC_ARTICLE_AGE_DAYS))
      .map((a) => ({
        id: a.id,
        sourceType: a.sourceType,
        slug: a.slug,
        canonicalPath: a.canonicalPath || `/blog/${a.slug}`,
        title: a.title,
        seoTitle: a.seoTitle || `${a.title} | FinovaX`,
        seoDescription: a.seoDescription || a.excerpt,
        ...(a.tags ? { tags: a.tags } : {}),
        ...(a.seoMetadata ? { seoMetadata: a.seoMetadata } : {}),
        categorySlug: a.categorySlug || 'general',
        categoryLabel: a.categoryLabel,
        readTime: a.readTime || '6 min read',
        authorName: a.authorName || 'FinovaX Editorial Research Team',
        authorRole: a.authorRole || 'Automated Research & Editorial Review Desk',
        reviewerName: a.reviewerName || 'Wajid Hussain (FinovaX Editorial Compliance Review)',
        reviewerRole: a.reviewerRole || 'YMYL Accuracy & FTC Disclosure Reviewer',
        lastReviewedAt: a.lastReviewedAt || a.updatedAt || a.publishedAt || undefined,
        excerpt: a.excerpt,
        bodyMarkdown: a.bodyMarkdown,
        contentParagraphs: a.bodyMarkdown
          .split(/\n{2,}/)
          .map((p) => p.replace(/^#+\s*/gm, '').trim())
          .filter(Boolean),
        keyTakeaways: a.keyTakeaways || [],
        faqs: a.faqs || [],
        sourceReferences: a.sourceReferences || [],
        ...(a.internalLinks ? { internalLinks: a.internalLinks } : {}),
        offerMeta: a.offerMeta ?? null,
        publishedAt: a.publishedAt,
        expiresAt: a.expiresAt ?? null,
        updatedAt: a.updatedAt,
      }));
  } catch {
    return [];
  }
}
