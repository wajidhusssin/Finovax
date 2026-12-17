import crypto from 'crypto';
import {
  computeExpiresAtIso,
  getIsoWeekKeyEt,
  isArticleWithinDisplayWindow,
  MAX_PUBLIC_ARTICLE_AGE_DAYS,
  TEN_DAYS_MS,
} from './freshness.ts';
import type {
  ArticleLifecycleStatus,
  ArticleOfferMeta,
  AutopilotArticleDraft,
  FinancialCategoryLabel,
  PublicArticleRecord,
  WeeklyQuotaRecord,
} from './types.ts';
import { CATEGORY_LABEL_TO_SLUG, VALID_FINANCIAL_CATEGORIES } from './types.ts';

export const AUTHORIZED_OWNER_UID = 'jjSzcoeDcNhewUk5NgL5IyGqU4T2';
export const AUTHORIZED_OWNER_EMAIL = 'wajid12.iub@gmail.com';
export const MIN_AI_PUBLISH_QUALITY_SCORE = 85;
export const MAX_AI_WEEKLY_QUOTA = 3;

const VALID_SLUG_REGEX = /^[a-z0-9-]+$/;
const VALID_HTTP_URL_REGEX = /^https?:\/\/.+/i;
const VALID_HTTPS_URL_REGEX = /^https:\/\/.+/i;
const DECEPTIVE_CTA_REGEX =
  /\b(guaranteed|instant approval|pre-approved|everyone approved|lowest rate guaranteed)\b/i;

const ALLOWED_STATUS_TRANSITIONS: Record<ArticleLifecycleStatus, Set<ArticleLifecycleStatus>> = {
  Draft: new Set(['Draft', 'Awaiting Approval', 'Approved', 'Scheduled', 'Published', 'Rejected']),
  'Awaiting Approval': new Set([
    'Awaiting Approval',
    'Approved',
    'Scheduled',
    'Published',
    'Rejected',
    'Draft',
  ]),
  Approved: new Set(['Approved', 'Scheduled', 'Published', 'Awaiting Approval', 'Draft']),
  Scheduled: new Set(['Scheduled', 'Published', 'Approved', 'Awaiting Approval', 'Draft']),
  Published: new Set(['Published', 'Draft']),
  Rejected: new Set(['Rejected', 'Draft', 'Awaiting Approval']),
};

export function redactSensitiveText(input: string): string {
  if (!input) return input;
  return input
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]')
    .replace(/"private_key"\s*:\s*"[^"]*"/gi, '"private_key":"[REDACTED]"')
    .replace(/Bearer\s+[A-Za-z0-9\-_.]+/gi, 'Bearer [REDACTED]')
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_KEY]');
}

export function computeSourceUrlHash(url: string): string {
  return crypto.createHash('sha256').update(url.trim().toLowerCase()).digest('hex');
}

export function assertValidStatusTransition(
  currentStatus: ArticleLifecycleStatus,
  nextStatus: ArticleLifecycleStatus
): void {
  const allowed = ALLOWED_STATUS_TRANSITIONS[currentStatus];
  if (!allowed || !allowed.has(nextStatus)) {
    throw new Error(`Invalid article status transition from "${currentStatus}" to "${nextStatus}".`);
  }
}

export function isOfferExpiredOrPausedNow(
  offerMeta: ArticleOfferMeta | null | undefined,
  nowMs: number = Date.now(),
  pausedOfferIds?: Set<string>
): boolean {
  if (!offerMeta) return false;
  if (offerMeta.offerExpiredOrPaused) {
    return true;
  }
  if (offerMeta.linkedOfferId && pausedOfferIds?.has(offerMeta.linkedOfferId)) {
    return true;
  }
  if (offerMeta.offerExpiresAt) {
    const expMs = Date.parse(offerMeta.offerExpiresAt);
    if (!Number.isFinite(expMs) || expMs <= nowMs) {
      return true;
    }
  }
  return false;
}

export function sanitizeAndValidateOfferMeta(
  rawMeta: ArticleOfferMeta,
  nowMs: number = Date.now(),
  requireUnexpiredForPublish = false,
  pausedOfferIds?: Set<string>
): ArticleOfferMeta {
  const providerName = String(rawMeta.providerName || '').trim().slice(0, 120);
  const productName = String(rawMeta.productName || '').trim().slice(0, 160);
  const companyUrl = String(rawMeta.companyUrl || '').trim();
  const offerLandingUrl = String(rawMeta.offerLandingUrl || '').trim();
  const affiliateTrackingUrl = rawMeta.affiliateTrackingUrl
    ? String(rawMeta.affiliateTrackingUrl).trim()
    : null;
  const ctaLabel = String(rawMeta.ctaLabel || '').trim().slice(0, 120);
  const disclosureText = String(rawMeta.disclosureText || '').trim().slice(0, 600);
  const offerExpiresAt = rawMeta.offerExpiresAt ? String(rawMeta.offerExpiresAt).trim() : null;

  if (!providerName || !productName) {
    throw new Error('Affiliate offer article requires both providerName and productName.');
  }
  if (!VALID_HTTPS_URL_REGEX.test(companyUrl) || companyUrl.length > 500) {
    throw new Error('Company URL must be a valid HTTPS address (<= 500 chars).');
  }
  if (!VALID_HTTPS_URL_REGEX.test(offerLandingUrl) || offerLandingUrl.length > 500) {
    throw new Error('Offer landing page URL must be a valid HTTPS address (<= 500 chars).');
  }
  if (affiliateTrackingUrl && (!VALID_HTTPS_URL_REGEX.test(affiliateTrackingUrl) || affiliateTrackingUrl.length > 500)) {
    throw new Error('Affiliate tracking link must be a valid HTTPS address (<= 500 chars).');
  }
  if (!ctaLabel || ctaLabel.length < 3 || DECEPTIVE_CTA_REGEX.test(ctaLabel)) {
    throw new Error('CTA label must be honest, clear, and free of approval guarantee claims.');
  }
  if (
    !disclosureText ||
    disclosureText.length < 20 ||
    !/\b(affiliate|commission|compensation|advertiser|referral)\b/i.test(disclosureText)
  ) {
    throw new Error('Affiliate offer article requires an explicit FTC-aligned affiliate disclosure.');
  }
  if (offerExpiresAt && !Number.isFinite(Date.parse(offerExpiresAt))) {
    throw new Error('Offer expiry date must be a valid ISO timestamp or date.');
  }

  const normalized: ArticleOfferMeta = {
    linkedOfferId: rawMeta.linkedOfferId ? String(rawMeta.linkedOfferId).trim().slice(0, 128) : null,
    providerName,
    productName,
    companyUrl,
    offerLandingUrl,
    affiliateTrackingUrl,
    offerExpiresAt: offerExpiresAt ? new Date(Date.parse(offerExpiresAt)).toISOString() : null,
    ctaLabel,
    disclosureText,
    offerExpiredOrPaused: Boolean(rawMeta.offerExpiredOrPaused),
  };

  if (requireUnexpiredForPublish && normalized.affiliateTrackingUrl) {
    if (isOfferExpiredOrPausedNow(normalized, nowMs, pausedOfferIds)) {
      throw new Error(
        `Cannot publish article with an expired or paused affiliate CTA for "${normalized.providerName}". Update the offer expiry or clear the tracking link first.`
      );
    }
  }

  return normalized;
}

export interface ArticleWriteValidationContext {
  existingDrafts: AutopilotArticleDraft[];
  knownBaselineSlugs: Set<string>;
  previousDraft?: AutopilotArticleDraft;
  pausedOfferIds?: Set<string>;
  nowMs?: number;
}

export function validateContentArticleForWrite(
  draft: AutopilotArticleDraft,
  context: ArticleWriteValidationContext
): AutopilotArticleDraft {
  const nowMs = context.nowMs ?? Date.now();
  const sourceType = draft.sourceType === 'manual' ? 'manual' : 'ai';

  const slug = draft.slug.trim().toLowerCase();
  if (!slug || slug.length > 160 || !VALID_SLUG_REGEX.test(slug)) {
    throw new Error('Article slug must contain lowercase letters, numbers, and hyphens only (1-160 chars).');
  }

  const title = draft.title.trim();
  if (title.length < 3 || title.length > 200) {
    throw new Error('Article title must be between 3 and 200 characters.');
  }

  const seoTitle = (draft.seoTitle || `${title} | FinovaX`).trim().slice(0, 160);
  const seoDescription = (draft.seoDescription || draft.excerpt || title).trim().slice(0, 320);

  if (!VALID_FINANCIAL_CATEGORIES.includes(draft.categoryLabel)) {
    throw new Error(`Invalid financial category: ${String(draft.categoryLabel)}.`);
  }
  const expectedSlug = CATEGORY_LABEL_TO_SLUG[draft.categoryLabel];
  if (draft.categorySlug !== expectedSlug) {
    throw new Error(
      `Category slug mismatch: "${draft.categorySlug}" does not match "${draft.categoryLabel}".`
    );
  }

  if (draft.excerpt.trim().length > 1200) {
    throw new Error('Article excerpt exceeds 1,200 character maximum.');
  }
  if (!draft.bodyMarkdown.trim() || draft.bodyMarkdown.length > 40000) {
    throw new Error('Article body must be non-empty and 40,000 characters or fewer.');
  }

  // Unique slug enforcement across all existing records + 6 baseline guides
  const conflictingSlug = context.existingDrafts.find(
    (other) => other.id !== draft.id && other.slug.toLowerCase() === slug
  );
  if (conflictingSlug || context.knownBaselineSlugs.has(slug)) {
    throw new Error(`Duplicate slug "${slug}" already exists in FinovaX records.`);
  }

  // Unique slot key enforcement for AI articles
  if (draft.scheduleSlotKey) {
    const conflictingSlot = context.existingDrafts.find(
      (other) =>
        other.id !== draft.id &&
        other.sourceType !== 'manual' &&
        other.scheduleSlotKey === draft.scheduleSlotKey &&
        other.status !== 'Rejected'
    );
    if (conflictingSlot) {
      throw new Error(
        `Scheduled slot "${draft.scheduleSlotKey}" is already occupied by article "${conflictingSlot.title}".`
      );
    }
  }

  if (context.previousDraft) {
    assertValidStatusTransition(context.previousDraft.status, draft.status);
  }

  // Validate affiliate offer metadata when attached (blocking expired CTA on initial publish)
  const isInitialPublishTransition =
    draft.status === 'Published' && context.previousDraft?.status !== 'Published';
  const validatedOfferMeta = draft.offerMeta
    ? sanitizeAndValidateOfferMeta(
        draft.offerMeta,
        nowMs,
        isInitialPublishTransition,
        context.pausedOfferIds
      )
    : null;

  // Enforce AI minimum 85/100 quality gate on publish
  const score = Math.round(draft.qualityCheck?.overallScore ?? 0);
  if (sourceType === 'ai' && draft.status === 'Published') {
    if (score < MIN_AI_PUBLISH_QUALITY_SCORE) {
      throw new Error(
        `AI article quality score (${score}/100) is below the required minimum of ${MIN_AI_PUBLISH_QUALITY_SCORE}/100.`
      );
    }
    if ((draft.qualityCheck?.blockingIssues?.length ?? 0) > 0) {
      throw new Error(
        `AI article cannot be published with unresolved blocking issues: ${draft.qualityCheck.blockingIssues[0]}`
      );
    }
  }

  // Validate source references URLs
  for (const ref of draft.sourceReferences || []) {
    if (!VALID_HTTP_URL_REGEX.test(ref.url)) {
      throw new Error(`Invalid source reference URL: ${ref.url}`);
    }
  }

  // Enforce strict 10-day window & immutability on Published timestamps
  let publishedAt = draft.publishedAt;
  let expiresAt = draft.expiresAt ?? null;

  if (draft.status === 'Published') {
    if (context.previousDraft?.status === 'Published') {
      // Editing an already-published article must NEVER reset publishedAt or extend expiresAt
      if (!context.previousDraft.publishedAt) {
        throw new Error('Existing published article is missing its immutable publishedAt timestamp.');
      }
      publishedAt = context.previousDraft.publishedAt;
      expiresAt =
        context.previousDraft.expiresAt || computeExpiresAtIso(context.previousDraft.publishedAt);
    } else {
      const candidatePub = publishedAt || new Date(nowMs).toISOString();
      const pubMs = Date.parse(candidatePub);
      if (!Number.isFinite(pubMs) || pubMs > nowMs + 60_000) {
        throw new Error('Published timestamp cannot be invalid or set in the future.');
      }
      publishedAt = new Date(pubMs).toISOString();
      expiresAt = computeExpiresAtIso(publishedAt, MAX_PUBLIC_ARTICLE_AGE_DAYS);
    }

    const pubMs = Date.parse(publishedAt);
    const expMs = expiresAt ? Date.parse(expiresAt) : NaN;
    if (!Number.isFinite(expMs) || expMs <= pubMs || expMs - pubMs > TEN_DAYS_MS + 1000) {
      throw new Error('Published article expiresAt must stay strictly within 10 days of publishedAt.');
    }
  }

  const canonicalPath =
    draft.canonicalPath && draft.canonicalPath.trim().startsWith('/')
      ? draft.canonicalPath.trim().slice(0, 200)
      : `/blog/${slug}`;
  const tags = Array.isArray(draft.tags)
    ? Array.from(new Set(draft.tags.map((t) => String(t).trim().slice(0, 48)).filter(Boolean))).slice(0, 8)
    : undefined;

  return {
    ...draft,
    sourceType,
    slug,
    canonicalPath,
    title,
    seoTitle,
    seoDescription,
    ...(tags ? { tags } : {}),
    ...(draft.seoMetadata
      ? {
          seoMetadata: {
            ...draft.seoMetadata,
            canonicalPath: draft.seoMetadata.canonicalPath || canonicalPath,
            faqSchemaEligible: (draft.faqs?.length || 0) >= 2,
            articleSchemaEligible: draft.seoMetadata.articleSchemaEligible ?? true,
          },
        }
      : {}),
    offerMeta: validatedOfferMeta,
    publishedAt,
    expiresAt,
  };
}

/**
 * Validates and constructs a stripped publicArticles document (ZERO ownerId allowed),
 * automatically suppressing affiliate tracking links if the linked offer is expired or paused.
 */
export function buildAndValidatePublicArticleRecord(
  draft: AutopilotArticleDraft,
  forceExpiredStatus = false,
  nowMs: number = Date.now(),
  pausedOfferIds?: Set<string>
): PublicArticleRecord {
  if (!draft.publishedAt) {
    throw new Error('Public article record requires a valid publishedAt timestamp.');
  }

  const expiresAt = draft.expiresAt || computeExpiresAtIso(draft.publishedAt, MAX_PUBLIC_ARTICLE_AGE_DAYS);
  const pubMs = Date.parse(draft.publishedAt);
  const expMs = Date.parse(expiresAt);

  if (!Number.isFinite(pubMs) || !Number.isFinite(expMs) || expMs <= pubMs || expMs - pubMs > TEN_DAYS_MS + 1000) {
    throw new Error('Public article violates the strict 10-day expiration window.');
  }

  const isFresh =
    draft.status === 'Published' &&
    !forceExpiredStatus &&
    isArticleWithinDisplayWindow(draft.publishedAt, nowMs, MAX_PUBLIC_ARTICLE_AGE_DAYS);

  const sourceType = draft.sourceType === 'manual' ? 'manual' : 'ai';

  let publicOfferMeta: ArticleOfferMeta | null | undefined = undefined;
  if (draft.offerMeta) {
    const expiredOrPaused = isOfferExpiredOrPausedNow(draft.offerMeta, nowMs, pausedOfferIds);
    publicOfferMeta = {
      ...draft.offerMeta,
      affiliateTrackingUrl: expiredOrPaused ? null : draft.offerMeta.affiliateTrackingUrl,
      ctaLabel: expiredOrPaused
        ? 'Offer Currently Paused or Expired'
        : draft.offerMeta.ctaLabel,
      offerExpiredOrPaused: expiredOrPaused,
    };
  }

  const cleanSlug = draft.slug.trim().toLowerCase();
  const canonicalPath =
    draft.canonicalPath && draft.canonicalPath.trim().startsWith('/')
      ? draft.canonicalPath.trim().slice(0, 200)
      : `/blog/${cleanSlug}`;
  const tags = Array.isArray(draft.tags)
    ? Array.from(new Set(draft.tags.map((t) => String(t).trim().slice(0, 48)).filter(Boolean))).slice(0, 8)
    : undefined;

  const record: PublicArticleRecord = {
    id: draft.id,
    sourceType,
    slug: cleanSlug,
    canonicalPath,
    title: draft.title.trim(),
    seoTitle: draft.seoTitle.trim() || `${draft.title.trim()} | FinovaX`,
    seoDescription: draft.seoDescription.trim() || draft.excerpt.trim(),
    ...(tags && tags.length > 0 ? { tags } : {}),
    ...(draft.seoMetadata
      ? {
          seoMetadata: {
            searchIntent: draft.seoMetadata.searchIntent,
            primaryKeyword: draft.seoMetadata.primaryKeyword,
            secondaryKeywords: draft.seoMetadata.secondaryKeywords,
            semanticTerms: draft.seoMetadata.semanticTerms,
            canonicalPath: draft.seoMetadata.canonicalPath || canonicalPath,
            headingOutline: draft.seoMetadata.headingOutline,
            faqSchemaEligible: (draft.faqs?.length || 0) >= 2,
            articleSchemaEligible: draft.seoMetadata.articleSchemaEligible ?? true,
            imageRecommendation: draft.seoMetadata.imageRecommendation ?? null,
          },
        }
      : {}),
    categoryLabel: draft.categoryLabel,
    categorySlug: draft.categorySlug,
    readTime: draft.readTime || '6 min read',
    authorName: 'FinovaX Editorial Research Team',
    authorRole:
      sourceType === 'manual'
        ? 'FinovaX Editorial Desk'
        : 'Automated Research & Editorial Review Desk',
    reviewerName: draft.reviewerName?.trim() || 'Wajid Hussain (FinovaX Editorial Compliance Review)',
    reviewerRole: draft.reviewerRole?.trim() || 'YMYL Accuracy & FTC Disclosure Reviewer',
    lastReviewedAt: draft.lastReviewedAt || draft.updatedAt || draft.publishedAt,
    excerpt: draft.excerpt.trim(),
    bodyMarkdown: draft.bodyMarkdown.trim(),
    keyTakeaways: (draft.keyTakeaways || []).slice(0, 12),
    faqs: (draft.faqs || []).slice(0, 10),
    sourceReferences: (draft.sourceReferences || []).slice(0, 15),
    ...(draft.internalLinks && draft.internalLinks.length > 0
      ? { internalLinks: draft.internalLinks.slice(0, 6) }
      : {}),
    ...(publicOfferMeta ? { offerMeta: publicOfferMeta } : {}),
    status: isFresh ? 'Published' : 'Expired',
    publishedAt: draft.publishedAt,
    expiresAt,
    updatedAt: draft.updatedAt || new Date(nowMs).toISOString(),
  };

  if ('ownerId' in (record as unknown as Record<string, unknown>)) {
    throw new Error('Security check failed: publicArticles record must never contain ownerId.');
  }

  return record;
}

/**
 * Counts AI-authored articles published during an ISO week (America/New_York).
 * Manual articles NEVER count toward the 3/week AI limit.
 * Owner-approved AI articles DO count toward the 3/week AI limit.
 */
export function countAiPublishedInIsoWeek(
  drafts: AutopilotArticleDraft[],
  targetWeekKey: string = getIsoWeekKeyEt()
): number {
  return drafts.filter((d) => {
    if (d.status !== 'Published' || !d.publishedAt) return false;
    if (d.sourceType === 'manual') return false;
    return getIsoWeekKeyEt(new Date(d.publishedAt)) === targetWeekKey;
  }).length;
}

export function assertWeeklyAiQuotaAvailable(params: {
  sourceType: 'ai' | 'manual';
  quotaRecord?: WeeklyQuotaRecord | null;
  drafts: AutopilotArticleDraft[];
  targetWeekKey?: string;
  weeklyLimit?: number;
}): { isoWeekKey: string; currentCount: number; limit: number } {
  const isoWeekKey = params.targetWeekKey ?? getIsoWeekKeyEt();
  const limit = Math.max(1, Math.min(MAX_AI_WEEKLY_QUOTA, params.weeklyLimit ?? MAX_AI_WEEKLY_QUOTA));

  // Manual articles do NOT consume AI weekly quota
  if (params.sourceType === 'manual') {
    return {
      isoWeekKey,
      currentCount: countAiPublishedInIsoWeek(params.drafts, isoWeekKey),
      limit,
    };
  }

  const fromDrafts = countAiPublishedInIsoWeek(params.drafts, isoWeekKey);
  const fromQuotaDoc = params.quotaRecord?.aiPublishedCount ?? 0;
  const currentCount = Math.max(fromDrafts, fromQuotaDoc);

  if (currentCount >= limit) {
    throw new Error(
      `Weekly AI publishing limit reached (${currentCount}/${limit} AI articles already published in ${isoWeekKey}). Manual publishing remains available.`
    );
  }

  return { isoWeekKey, currentCount, limit };
}

export function sanitizeCategoryPair(categoryLabel: FinancialCategoryLabel) {
  return {
    categoryLabel,
    categorySlug: CATEGORY_LABEL_TO_SLUG[categoryLabel],
  };
}
