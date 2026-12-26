import { generateArticleFromResearchItem, isGeminiConfigured } from './aiWriter.ts';
import {
  assertWeeklyAiQuotaAvailable,
  AUTHORIZED_OWNER_UID,
  countAiPublishedInIsoWeek,
  MIN_AI_PUBLISH_QUALITY_SCORE,
  sanitizeAndValidateOfferMeta,
  validateContentArticleForWrite,
} from './backendValidator.ts';
import { getArchivedBaselineSlugSet } from './baselineArchive.ts';
import { fetchFeedFromSource } from './feedMonitor.ts';
import {
  acquireSlotLeaseTx,
  FIRESTORE_AI_COLLECTIONS,
  getAdminFirestore,
  publishArticleAtomicallyTx,
  updatePublishedArticleAtomicallyTx,
} from './firestoreStore.ts';
import {
  computeExpiresAtIso,
  DEFAULT_CATCH_UP_HOURS,
  DEFAULT_PUBLISH_HOUR_ET,
  getIsoWeekKeyEt,
  getNextScheduledSlotEt,
  getScheduledSlotKeyEt,
  isWithinScheduledCatchUpWindowEt,
  selectNextTargetCategory,
} from './freshness.ts';
import {
  buildAffiliateOfferArticleDraft,
  type OfferArticleBuilderInput,
} from './offerArticleBuilder.ts';
import {
  buildInternalLinkSuggestions,
  findClosestDuplicate,
  computeTitleSimilarity,
  runQualityAndSafetyAudit,
} from './qualityGate.ts';
import {
  appendExecutionLog,
  countPublishedInWindow,
  EXISTING_PUBLIC_ARTICLES_SEED,
  loadAutopilotStore,
  persistAutopilotStore,
} from './store.ts';
import {
  type ArticleOfferMeta,
  type AutopilotArticleDraft,
  type AutopilotExecutionLog,
  type AutopilotStoreState,
  CATEGORY_LABEL_TO_SLUG,
  type FinancialCategoryLabel,
  type ResearchQueueItem,
  type SourceReference,
  VALID_FINANCIAL_CATEGORIES,
} from './types.ts';
import {
  evaluateTopicRelevance,
  MINIMUM_CONSUMER_RELEVANCE_SCORE,
} from './topicRelevance.ts';

let activeRunPromise: Promise<AutopilotExecutionLog> | null = null;
let schedulerTimer: NodeJS.Timeout | null = null;

function computeNextScheduleIso(store: AutopilotStoreState): string {
  const publishHourEt = store.settings.publishHourEt ?? DEFAULT_PUBLISH_HOUR_ET;
  return getNextScheduledSlotEt(new Date(), publishHourEt).scheduledAtIso;
}

function buildPausedOfferSet(store: AutopilotStoreState): Set<string> {
  return new Set((store.pausedOfferIds || []).map((id) => String(id).trim()).filter(Boolean));
}

function buildManualSlug(rawSlug: string | undefined, title: string): string {
  const base = (rawSlug || title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
    .replace(/-+$/g, '');
  return base || `finovax-guide-${Date.now()}`;
}

export function isSchedulerRunning(): boolean {
  return activeRunPromise !== null;
}

export function isRetryDue(nextRetryAt: string | null | undefined, nowMs = Date.now()): boolean {
  if (!nextRetryAt) return true;
  const retryAtMs = Date.parse(nextRetryAt);
  // Corrupt legacy metadata must not permanently strand a queued item.
  return !Number.isFinite(retryAtMs) || retryAtMs <= nowMs;
}

export function getNextRetryMetadata(retryCount?: number): { retryCount: number; delayMs: number } {
  const safeRetryCount =
    Number.isSafeInteger(retryCount) && (retryCount as number) >= 0
      ? (retryCount as number)
      : 0;
  const nextRetryCount = safeRetryCount + 1;
  const delayMs = Math.min(
    6 * 60 * 60 * 1000,
    5 * 60 * 1000 * 2 ** Math.min(nextRetryCount - 1, 6)
  );
  return { retryCount: nextRetryCount, delayMs };
}

export async function runAutopilotCycle(options: {
  trigger: 'manual' | 'scheduled' | 'item-action';
  discoverOnly?: boolean;
  maxDraftsOverride?: number;
  targetCategory?: FinancialCategoryLabel;
  scheduleSlotKey?: string | null;
}): Promise<AutopilotExecutionLog> {
  if (activeRunPromise) {
    return {
      id: `log-${Date.now()}`,
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      trigger: options.trigger,
      status: 'skipped',
      sourcesChecked: 0,
      topicsDiscovered: 0,
      articlesResearched: 0,
      draftsGenerated: 0,
      autoPublishedCount: 0,
      duplicatesSkipped: 0,
      failedJobsCount: 0,
      message: 'Skipped run because another Autopilot job is already in progress.',
      errors: [],
    };
  }

  activeRunPromise = (async () => {
    const startedAt = new Date().toISOString();
    const store = loadAutopilotStore();
    // Re-screen legacy queued records against the current relevance, category, and freshness rules.
    const orderedQueue = [...store.researchQueue].sort(
      (a, b) => Date.parse(a.discoveredAt || '') - Date.parse(b.discoveredAt || '')
    );
    const acceptedQueueTitles: string[] = [];
    for (const item of orderedQueue) {
      if (item.status !== 'queued' && item.status !== 'rejected-irrelevant') continue;
      const evaluation = evaluateTopicRelevance(
        item.headline,
        item.summarySnippet,
        item.sourceOrg,
        item.sourceUrl,
        item.sourceReliabilityTier,
        item.publishedAt
      );
      item.relevanceScore = evaluation.relevanceScore;
      item.rejectionReason = evaluation.rejectionReason;
      item.sourceReliabilityTier = evaluation.sourceReliabilityTier;
      item.isConsumerRelevant = evaluation.isRelevant;
      item.suggestedCategory = evaluation.matchedCategory;
      item.freshnessStatus = evaluation.freshnessStatus;
      item.freshnessDays = evaluation.freshnessDays;
      item.researchNotes = evaluation.researchNotes;
      if (!evaluation.isRelevant) {
        item.status = 'rejected-irrelevant';
      } else {
        const duplicateTitle = acceptedQueueTitles.find(
          (title) => computeTitleSimilarity(item.headline, title) >= 0.72
        );
        if (duplicateTitle) {
          item.status = 'duplicate-skipped';
          item.duplicateOfTitle = duplicateTitle;
          item.rejectionReason = `Duplicate of \"${duplicateTitle}\"`;
        } else {
          item.status = 'queued';
          item.duplicateOfTitle = null;
          acceptedQueueTitles.push(item.headline);
        }
      }
    }
    store.settings.lastRunStatus = 'running';
    await persistAutopilotStore(store);

    let sourcesChecked = 0;
    let topicsDiscovered = 0;
    let articlesResearched = 0;
    let draftsGenerated = 0;
    let autoPublishedCount = 0;
    let duplicatesSkipped = 0;
    let failedJobsCount = 0;
    const errors: string[] = [];

    const resolvedTargetCategory =
      options.targetCategory && VALID_FINANCIAL_CATEGORIES.includes(options.targetCategory)
        ? options.targetCategory
        : selectNextTargetCategory(store.drafts, store.settings.categoryRotationIndex ?? 0);

    try {
      const enabledSources = store.sources.filter((s) => s.enabled);

      // Step 1: Monitor enabled US financial RSS & API sources
      for (const source of enabledSources) {
        sourcesChecked += 1;
        try {
          const items = await fetchFeedFromSource(source);
          source.lastCheckedAt = new Date().toISOString();
          source.lastStatus = 'ok';
          source.lastError = null;
          source.itemsDiscoveredCount = items.length;

          for (const entry of items.slice(0, store.settings.maxTopicsPerRun)) {
            const alreadySeenUrl = store.researchQueue.some(
              (q) => q.sourceUrl.trim().toLowerCase() === entry.sourceUrl.trim().toLowerCase()
            );
            if (alreadySeenUrl) continue;

            const dup = findClosestDuplicate(entry.headline, entry.sourceUrl, store);
            const isDup = dup.exactUrlMatch || dup.similarityScore >= 0.72;

            const relevance =
              entry.relevanceScore !== undefined
                ? {
                    relevanceScore: entry.relevanceScore,
                    isRelevant: entry.isRelevant ?? true,
                    rejectionReason: entry.rejectionReason ?? null,
                    matchedCategory: entry.suggestedCategory,
                    sourceReliabilityTier: entry.sourceReliabilityTier || source.trustTier,
                    freshnessStatus: entry.freshnessStatus,
                    freshnessDays: entry.freshnessDays,
                    researchNotes: entry.researchNotes ?? null,
                  }
                : evaluateTopicRelevance(
                    entry.headline,
                    entry.summarySnippet,
                    source.organization,
                    entry.sourceUrl,
                    source.trustTier,
                    entry.publishedAt
                  );

            const isConsumerRelevant = relevance.isRelevant;

            const queueItem: ResearchQueueItem = {
              id: `rq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              sourceId: source.id,
              sourceName: source.name,
              sourceOrg: source.organization,
              sourceUrl: entry.sourceUrl,
              publishedAt: entry.publishedAt,
              headline: entry.headline,
              summarySnippet: entry.summarySnippet,
              suggestedCategory: relevance.matchedCategory,
              status: isDup
                ? 'duplicate-skipped'
                : !isConsumerRelevant
                ? 'rejected-irrelevant'
                : 'queued',
              similarityScore: dup.similarityScore,
              duplicateOfTitle: dup.duplicateOfTitle,
              draftId: null,
              error: null,
              discoveredAt: new Date().toISOString(),
              relevanceScore: relevance.relevanceScore,
              rejectionReason: isDup
                ? `Duplicate of "${dup.duplicateOfTitle}"`
                : relevance.rejectionReason,
              sourceReliabilityTier: relevance.sourceReliabilityTier,
              isConsumerRelevant,
              freshnessStatus: relevance.freshnessStatus,
              freshnessDays: relevance.freshnessDays,
              researchNotes: relevance.researchNotes,
            };

            store.researchQueue.unshift(queueItem);
            if (isDup) {
              duplicatesSkipped += 1;
            } else if (!isConsumerRelevant) {
              // Discovered but rejected as non-consumer administrative notice or below threshold
            } else {
              topicsDiscovered += 1;
            }
          }
        } catch (err) {
          const msg = `${source.name}: ${err instanceof Error ? err.message : String(err)}`;
          source.lastCheckedAt = new Date().toISOString();
          source.lastStatus = 'error';
          source.lastError = err instanceof Error ? err.message : String(err);
          failedJobsCount += 1;
          errors.push(msg);
        }
      }

      store.researchQueue = store.researchQueue.slice(0, 150);

      // Step 2: Research & Generate drafts prioritized by 8-category rotator
      if (!options.discoverOnly) {
        const targetCount = Math.max(
          0,
          Math.min(5, options.maxDraftsOverride ?? store.settings.maxDraftsPerRun)
        );

        // Strictly exclude items with status !== 'queued', stale freshness, or low relevance / rejection reason
        const allQueued = store.researchQueue.filter(
          (q) =>
            q.status === 'queued' &&
            q.freshnessStatus !== 'stale' &&
            q.freshnessStatus !== 'unknown' &&
            Number.isFinite(Date.parse(q.publishedAt)) &&
            isRetryDue(q.nextRetryAt) &&
            (q.relevanceScore === undefined || q.relevanceScore >= 65) &&
            !q.rejectionReason
        );
        const matchingCategory = allQueued.filter(
          (q) => q.suggestedCategory === resolvedTargetCategory
        );
        const remainingQueued = allQueued.filter(
          (q) => q.suggestedCategory !== resolvedTargetCategory
        );
        const queuedCandidates = [...matchingCategory, ...remainingQueued].slice(0, targetCount);

        if (queuedCandidates.length > 0 && !isGeminiConfigured()) {
          failedJobsCount += queuedCandidates.length;
          errors.push(
            'GEMINI_API_KEY is not configured. Discovered feed topics were queued, but AI article research and drafting could not run.'
          );
        } else if (queuedCandidates.length > 0) {
          for (let i = 0; i < queuedCandidates.length; i++) {
            const candidate = queuedCandidates[i];
            articlesResearched += 1;
            candidate.status = 'researching';
            candidate.error = null;

            try {
              const related = store.researchQueue.filter(
                (other) =>
                  other.id !== candidate.id &&
                  other.suggestedCategory === candidate.suggestedCategory &&
                  other.status !== 'failed'
              );
              const draft = await generateArticleFromResearchItem(candidate, related, store);
              if (options.scheduleSlotKey && i === 0) {
                draft.scheduleSlotKey = options.scheduleSlotKey;
              }
              await applyPublishingPolicyToDraft(draft, store);

              store.drafts.unshift(draft);
              candidate.status = 'drafted';
              candidate.draftId = draft.id;
              draftsGenerated += 1;
              store.settings.categoryRotationIndex =
                ((store.settings.categoryRotationIndex ?? 0) + 1) % VALID_FINANCIAL_CATEGORIES.length;

              if (draft.status === 'Published' && draft.autoPublished) {
                autoPublishedCount += 1;
              }

              if (options.scheduleSlotKey && i === 0) {
                if (!store.schedulerLocks) store.schedulerLocks = {};
                store.schedulerLocks[options.scheduleSlotKey] = {
                  ownerId: AUTHORIZED_OWNER_UID,
                  slotKey: options.scheduleSlotKey,
                  leaseId: `local-${Date.now()}`,
                  status: 'completed',
                  outcome: draft.status === 'Published' ? 'published' : 'awaiting-approval',
                  articleId: draft.id,
                  attemptCount: 1,
                  leaseExpiresAt: new Date(Date.now() + 90_000).toISOString(),
                  updatedAt: new Date().toISOString(),
                };
              }
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err);
              candidate.status = 'queued';
              const retry = getNextRetryMetadata(candidate.retryCount);
              candidate.retryCount = retry.retryCount;
              candidate.nextRetryAt = new Date(Date.now() + retry.delayMs).toISOString();
              candidate.error = msg;
              failedJobsCount += 1;
              errors.push(`AI Draft failed for "${candidate.headline.slice(0, 60)}": ${msg}`);
            }
          }
        }
      }

      const finishedAt = new Date().toISOString();
      const status: AutopilotExecutionLog['status'] =
        errors.length === 0
          ? 'success'
          : sourcesChecked > 0 &&
              (topicsDiscovered > 0 || draftsGenerated > 0 || errors.length < enabledSources.length)
            ? 'partial'
            : 'failed';

      const summaryMessage = options.discoverOnly
        ? `Monitored ${sourcesChecked} source(s): discovered ${topicsDiscovered} new topic(s), skipped ${duplicatesSkipped} duplicate(s)${failedJobsCount ? `, ${failedJobsCount} error(s)` : ''}.`
        : `Checked ${sourcesChecked} source(s) (Target: ${resolvedTargetCategory}), queued ${topicsDiscovered} topic(s), generated ${draftsGenerated} draft(s), auto-published ${autoPublishedCount}${failedJobsCount ? `, ${failedJobsCount} failed job(s)` : ''}.`;

      store.settings.lastRunAt = finishedAt;
      store.settings.lastRunStatus = status;
      store.settings.lastRunMessage = summaryMessage;
      if (store.settings.automationEnabled) {
        store.settings.nextRunAt = computeNextScheduleIso(store);
      }

      const logEntry: AutopilotExecutionLog = {
        id: `log-${Date.now()}`,
        startedAt,
        finishedAt,
        trigger: options.trigger,
        status,
        sourcesChecked,
        topicsDiscovered,
        articlesResearched,
        draftsGenerated,
        autoPublishedCount,
        duplicatesSkipped,
        failedJobsCount,
        message: summaryMessage,
        errors,
      };
      appendExecutionLog(store, logEntry);
      await persistAutopilotStore(store);
      return logEntry;
    } catch (err) {
      const finishedAt = new Date().toISOString();
      const msg = err instanceof Error ? err.message : String(err);
      store.settings.lastRunAt = finishedAt;
      store.settings.lastRunStatus = 'failed';
      store.settings.lastRunMessage = `Automation run failed: ${msg}`;
      const logEntry: AutopilotExecutionLog = {
        id: `log-${Date.now()}`,
        startedAt,
        finishedAt,
        trigger: options.trigger,
        status: 'failed',
        sourcesChecked,
        topicsDiscovered,
        articlesResearched,
        draftsGenerated,
        autoPublishedCount,
        duplicatesSkipped,
        failedJobsCount: failedJobsCount + 1,
        message: `Run aborted with error: ${msg}`,
        errors: [...errors, msg],
      };
      appendExecutionLog(store, logEntry);
      await persistAutopilotStore(store);
      return logEntry;
    } finally {
      activeRunPromise = null;
    }
  })();

  return activeRunPromise;
}

function recordAiQuotaIncrement(
  store: AutopilotStoreState,
  isoWeekKey: string,
  incrementBy = 1
): void {
  if (!store.weeklyQuotas) {
    store.weeklyQuotas = {};
  }
  const current = store.weeklyQuotas[isoWeekKey]?.aiPublishedCount ?? 0;
  const fromDrafts = countAiPublishedInIsoWeek(store.drafts, isoWeekKey);
  store.weeklyQuotas[isoWeekKey] = {
    ownerId: AUTHORIZED_OWNER_UID,
    isoWeekKey,
    aiPublishedCount: Math.max(current + incrementBy, fromDrafts),
    updatedAt: new Date().toISOString(),
  };
}

export async function applyPublishingPolicyToDraft(
  draft: AutopilotArticleDraft,
  store: AutopilotStoreState
): Promise<void> {
  const mode = store.settings.mode;
  if (mode === 'Manual') {
    draft.status = 'Draft';
    draft.autoPublished = false;
    return;
  }

  if (mode === 'Approval') {
    draft.status = 'Awaiting Approval';
    draft.autoPublished = false;
    return;
  }

  // Controlled Auto-Publish mode: strict >= 85 quality gate + max 3 AI/week + daily cap
  const isoWeekKey = getIsoWeekKeyEt();
  const weeklyLimit = Math.min(
    3,
    Math.max(1, store.settings.weeklyAiLimit ?? store.settings.weeklyPublishLimit ?? 3)
  );
  const publishedToday = countPublishedInWindow(store.drafts, 24);
  const aiPublishedThisWeek = Math.max(
    countAiPublishedInIsoWeek(store.drafts, isoWeekKey),
    store.weeklyQuotas?.[isoWeekKey]?.aiPublishedCount ?? 0
  );
  const underDailyCap = publishedToday < Math.max(1, store.settings.dailyPublishLimit);
  const underWeeklyAiCap = aiPublishedThisWeek < weeklyLimit;
  const meetsQualityFloor = (draft.qualityCheck?.overallScore ?? 0) >= MIN_AI_PUBLISH_QUALITY_SCORE;

  const highRiskHeld =
    store.settings.requireApprovalForHighRisk && draft.qualityCheck.riskLevel === 'high';

  if (
    meetsQualityFloor &&
    draft.qualityCheck.passed &&
    !draft.qualityCheck.requiresOwnerApproval &&
    !highRiskHeld &&
    underDailyCap &&
    underWeeklyAiCap
  ) {
    const nowIso = new Date().toISOString();
    const candidate: AutopilotArticleDraft = {
      ...draft,
      sourceType: draft.sourceType === 'manual' ? 'manual' : 'ai',
      status: 'Published',
      publishedAt: nowIso,
      expiresAt: computeExpiresAtIso(nowIso),
      updatedAt: nowIso,
      autoPublished: true,
      failureNote: null,
    };

    try {
      const pausedOfferIds = buildPausedOfferSet(store);
      const validated = validateContentArticleForWrite(candidate, {
        existingDrafts: store.drafts,
        knownBaselineSlugs: getArchivedBaselineSlugSet(),
        previousDraft: draft,
        pausedOfferIds,
      });

      const adminDb = getAdminFirestore();
      if (adminDb) {
        const committed = await publishArticleAtomicallyTx(adminDb, {
          draft: validated,
          existingDrafts: store.drafts,
          knownBaselineSlugs: getArchivedBaselineSlugSet(),
          weeklyLimit,
          pausedOfferIds,
        });
        Object.assign(draft, committed);
      } else {
        Object.assign(draft, validated);
      }
      if (validated.sourceType !== 'manual') {
        recordAiQuotaIncrement(store, isoWeekKey, 1);
      }
    } catch (err) {
      draft.status = 'Awaiting Approval';
      draft.publishedAt = null;
      draft.expiresAt = null;
      draft.autoPublished = false;
      draft.failureNote = err instanceof Error ? err.message : 'Held for owner review.';
    }
  } else {
    draft.status = 'Awaiting Approval';
    draft.autoPublished = false;
    if (!underDailyCap || !underWeeklyAiCap) {
      draft.failureNote = `Held in approval queue because weekly AI quota (${aiPublishedThisWeek}/${weeklyLimit}) or daily cap was reached.`;
    } else if (!meetsQualityFloor) {
      draft.failureNote = `Held for owner review because quality score (${draft.qualityCheck.overallScore}/100) is below ${MIN_AI_PUBLISH_QUALITY_SCORE}/100.`;
    } else if (highRiskHeld || draft.qualityCheck.requiresOwnerApproval) {
      draft.failureNote = 'Held for owner approval by the financial safety & accuracy gate.';
    }
  }
}

export async function generateDraftForSpecificItem(
  itemId: string
): Promise<{ ok: true; draft: AutopilotArticleDraft } | { ok: false; error: string }> {
  const store = loadAutopilotStore();
  const item = store.researchQueue.find((q) => q.id === itemId);
  if (!item) {
    return { ok: false, error: 'Research queue item not found.' };
  }

  if (item.draftId) {
    const existing = store.drafts.find((d) => d.id === item.draftId);
    if (existing) {
      return { ok: true, draft: existing };
    }
  }

  // Guard against drafting irrelevant or weakly relevant topics
  if (
    item.status === 'rejected-irrelevant' ||
    (item.relevanceScore !== undefined && item.relevanceScore < MINIMUM_CONSUMER_RELEVANCE_SCORE) ||
    item.rejectionReason
  ) {
    return {
      ok: false,
      error: `Cannot draft article: Topic was rejected as irrelevant or below minimum consumer threshold (${item.relevanceScore ?? 0}/100). Reason: ${item.rejectionReason || 'Topic lacks consumer financial relevance'}`,
    };
  }

  // If item was queued prior to scoring, evaluate on-the-fly to prevent drafting weakly relevant topics
  if (item.relevanceScore === undefined) {
    const evalResult = evaluateTopicRelevance(
      item.headline,
      item.summarySnippet,
      item.sourceOrg,
      item.sourceUrl,
      undefined,
      item.publishedAt
    );
    item.relevanceScore = evalResult.relevanceScore;
    item.rejectionReason = evalResult.rejectionReason;
    item.sourceReliabilityTier = evalResult.sourceReliabilityTier;
    item.isConsumerRelevant = evalResult.isRelevant;
    item.freshnessStatus = evalResult.freshnessStatus;
    item.freshnessDays = evalResult.freshnessDays;
    item.researchNotes = evalResult.researchNotes;
    if (evalResult.matchedCategory) {
      item.suggestedCategory = evalResult.matchedCategory;
    }

    if (!evalResult.isRelevant) {
      item.status = 'rejected-irrelevant';
      await persistAutopilotStore(store);
      return {
        ok: false,
        error: `Cannot draft article: Topic scored ${evalResult.relevanceScore}/100 (below minimum threshold of ${MINIMUM_CONSUMER_RELEVANCE_SCORE}/100). Reason: ${evalResult.rejectionReason || 'Topic lacks consumer financial relevance'}`,
      };
    }
  }

  if (!isGeminiConfigured()) {
    return {
      ok: false,
      error:
        'GEMINI_API_KEY is not configured in the server environment. Please configure GEMINI_API_KEY to run AI research and drafting.',
    };
  }

  const startedAt = new Date().toISOString();
  item.status = 'researching';
  item.error = null;
  await persistAutopilotStore(store);

  try {
    const related = store.researchQueue.filter(
      (other) =>
        other.id !== item.id &&
        other.suggestedCategory === item.suggestedCategory &&
        other.status !== 'failed'
    );
    const draft = await generateArticleFromResearchItem(item, related, store);
    await applyPublishingPolicyToDraft(draft, store);

    store.drafts.unshift(draft);
    item.status = 'drafted';
    item.draftId = draft.id;

    appendExecutionLog(store, {
      id: `log-${Date.now()}`,
      startedAt,
      finishedAt: new Date().toISOString(),
      trigger: 'item-action',
      status: 'success',
      sourcesChecked: 0,
      topicsDiscovered: 0,
      articlesResearched: 1,
      draftsGenerated: 1,
      autoPublishedCount: draft.status === 'Published' && draft.autoPublished ? 1 : 0,
      duplicatesSkipped: 0,
      failedJobsCount: 0,
      message: `Generated draft "${draft.title}" (Quality ${draft.qualityCheck.overallScore}/100 · Status: ${draft.status}).`,
      errors: [],
    });
    await persistAutopilotStore(store);

    return { ok: true, draft };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    item.status = 'failed';
    item.error = msg;
    appendExecutionLog(store, {
      id: `log-${Date.now()}`,
      startedAt,
      finishedAt: new Date().toISOString(),
      trigger: 'item-action',
      status: 'failed',
      sourcesChecked: 0,
      topicsDiscovered: 0,
      articlesResearched: 1,
      draftsGenerated: 0,
      autoPublishedCount: 0,
      duplicatesSkipped: 0,
      failedJobsCount: 1,
      message: `AI research/writing failed for "${item.headline.slice(0, 60)}": ${msg}`,
      errors: [msg],
    });
    await persistAutopilotStore(store);
    return { ok: false, error: msg };
  }
}

export async function generateAndStoreOfferArticle(
  input: OfferArticleBuilderInput
): Promise<{ ok: true; draft: AutopilotArticleDraft } | { ok: false; error: string }> {
  if (!isGeminiConfigured()) {
    return {
      ok: false,
      error:
        'GEMINI_API_KEY is not configured in the server environment. Configure GEMINI_API_KEY to use the Affiliate Offer Article Builder.',
    };
  }

  const startedAt = new Date().toISOString();
  const store = loadAutopilotStore();

  try {
    const draft = await buildAffiliateOfferArticleDraft(input, store);
    const validated = validateContentArticleForWrite(draft, {
      existingDrafts: store.drafts,
      knownBaselineSlugs: getArchivedBaselineSlugSet(),
      pausedOfferIds: buildPausedOfferSet(store),
    });

    store.drafts.unshift(validated);
    appendExecutionLog(store, {
      id: `log-${Date.now()}`,
      startedAt,
      finishedAt: new Date().toISOString(),
      trigger: 'offer-builder',
      status: 'success',
      sourcesChecked: 2,
      topicsDiscovered: 1,
      articlesResearched: 1,
      draftsGenerated: 1,
      autoPublishedCount: 0,
      duplicatesSkipped: 0,
      failedJobsCount: 0,
      message: `Affiliate Offer Article "${validated.title}" created for ${input.providerName} (Quality ${validated.qualityCheck.overallScore}/100 · Status: Awaiting Approval).`,
      errors: [],
    });
    await persistAutopilotStore(store);
    return { ok: true, draft: validated };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    appendExecutionLog(store, {
      id: `log-${Date.now()}`,
      startedAt,
      finishedAt: new Date().toISOString(),
      trigger: 'offer-builder',
      status: 'failed',
      sourcesChecked: 0,
      topicsDiscovered: 0,
      articlesResearched: 1,
      draftsGenerated: 0,
      autoPublishedCount: 0,
      duplicatesSkipped: 0,
      failedJobsCount: 1,
      message: `Affiliate Offer Builder failed for ${input.providerName}: ${msg}`,
      errors: [msg],
    });
    await persistAutopilotStore(store);
    return { ok: false, error: msg };
  }
}

export interface ManualArticleCreateInput {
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
  publishNow?: boolean;
}

export async function createManualArticle(
  input: ManualArticleCreateInput
): Promise<
  { ok: true; draft: AutopilotArticleDraft } | { ok: false; error: string; conflict?: boolean }
> {
  const store = loadAutopilotStore();
  const title = String(input.title || '').trim();
  const excerpt = String(input.excerpt || '').trim();
  const bodyMarkdown = String(input.bodyMarkdown || '').trim();

  if (title.length < 5 || title.length > 200) {
    return { ok: false, error: 'Manual article title must be between 5 and 200 characters.' };
  }
  if (!VALID_FINANCIAL_CATEGORIES.includes(input.categoryLabel)) {
    return { ok: false, error: 'Please select a valid FinovaX financial category.' };
  }
  if (excerpt.length < 20 || excerpt.length > 1200) {
    return { ok: false, error: 'Article summary/excerpt must be between 20 and 1,200 characters.' };
  }
  if (bodyMarkdown.length < 100 || bodyMarkdown.length > 40000) {
    return { ok: false, error: 'Article body must be between 100 and 40,000 characters.' };
  }

  const nowIso = new Date().toISOString();
  const publishNow = Boolean(input.publishNow);
  const categorySlug = CATEGORY_LABEL_TO_SLUG[input.categoryLabel];
  const slug = buildManualSlug(input.slug, title);
  const wordCount = bodyMarkdown.split(/\s+/).filter(Boolean).length;
  const readTime = `${Math.max(2, Math.round(wordCount / 200))} min read`;
  const id = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const pausedSet = buildPausedOfferSet(store);
  let normalizedOfferMeta: ArticleOfferMeta | null = null;
  if (input.offerMeta) {
    try {
      normalizedOfferMeta = sanitizeAndValidateOfferMeta(
        input.offerMeta,
        Date.now(),
        publishNow,
        pausedSet
      );
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid affiliate offer metadata.',
      };
    }
  }

  const draftCandidate: AutopilotArticleDraft = {
    id,
    sourceType: 'manual',
    researchItemId: null,
    firestoreArticleId: null,
    slug,
    title,
    seoTitle: (input.seoTitle || `${title} | FinovaX`).trim().slice(0, 160),
    seoDescription: (input.seoDescription || excerpt).trim().slice(0, 320),
    keywords: Array.isArray(input.keywords)
      ? input.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 10)
      : [input.categoryLabel, 'US Personal Finance'],
    categoryLabel: input.categoryLabel,
    categorySlug,
    readTime,
    excerpt,
    bodyMarkdown,
    keyTakeaways: Array.isArray(input.keyTakeaways)
      ? input.keyTakeaways.map((k) => String(k).trim()).filter(Boolean).slice(0, 6)
      : [],
    faqs: [],
    sourceReferences: Array.isArray(input.sourceReferences)
      ? input.sourceReferences.slice(0, 10)
      : [],
    internalLinks: store.settings.autoInternalLinking
      ? buildInternalLinkSuggestions(input.categoryLabel, `${title} ${bodyMarkdown}`)
      : [],
    offerMeta: normalizedOfferMeta,
    qualityCheck: {
      overallScore: 95,
      passed: true,
      riskLevel: 'low',
      requiresOwnerApproval: false,
      summary: 'Owner-authored manual publication.',
      checks: [],
      warnings: [],
      blockingIssues: [],
    },
    status: publishNow ? 'Published' : 'Draft',
    modeCreated: 'Manual',
    scheduleSlotKey: null,
    scheduledFor: null,
    publishedAt: publishNow ? nowIso : null,
    expiresAt: publishNow ? computeExpiresAtIso(nowIso) : null,
    sourcePublishedAt: nowIso,
    sourceUrlHash: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    firestoreSyncedAt: null,
    autoPublished: false,
    failureNote: null,
  };

  draftCandidate.qualityCheck = runQualityAndSafetyAudit(
    draftCandidate,
    store,
    MIN_AI_PUBLISH_QUALITY_SCORE
  );

  try {
    const validated = validateContentArticleForWrite(draftCandidate, {
      existingDrafts: store.drafts,
      knownBaselineSlugs: new Set([
        ...getArchivedBaselineSlugSet(),
        ...EXISTING_PUBLIC_ARTICLES_SEED.map((a) => a.slug),
      ]),
      pausedOfferIds: pausedSet,
    });

    const adminDb = getAdminFirestore();
    let finalRecord = validated;
    if (adminDb && publishNow) {
      finalRecord = await publishArticleAtomicallyTx(adminDb, {
        draft: validated,
        existingDrafts: store.drafts,
        knownBaselineSlugs: getArchivedBaselineSlugSet(),
      });
    }

    store.drafts.unshift(finalRecord);
    if (publishNow) {
      appendExecutionLog(store, {
        id: `log-${Date.now()}`,
        startedAt: nowIso,
        finishedAt: new Date().toISOString(),
        trigger: 'manual-publish',
        status: 'success',
        sourcesChecked: 0,
        topicsDiscovered: 0,
        articlesResearched: 0,
        draftsGenerated: 0,
        autoPublishedCount: 0,
        manualPublishedCount: 1,
        duplicatesSkipped: 0,
        failedJobsCount: 0,
        message: `Manual Owner article published (10-day window · exempt from AI quota): "${finalRecord.title}".`,
        errors: [],
      });
    }
    await persistAutopilotStore(store);
    return { ok: true, draft: finalRecord };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Manual article validation failed.';
    return {
      ok: false,
      error: msg,
      conflict: msg.toLowerCase().includes('duplicate'),
    };
  }
}

export async function syncOfferStatesWithStore(params: {
  pausedOfferIds: string[];
  offerExpiresMap?: Record<string, string | null>;
}): Promise<{ pausedOfferIds: string[]; updatedDraftCount: number }> {
  const store = loadAutopilotStore();
  const cleanPaused = Array.from(
    new Set(
      (params.pausedOfferIds || [])
        .map((id) => String(id).trim())
        .filter((id) => id.length > 0 && id.length <= 128)
    )
  );
  store.pausedOfferIds = cleanPaused;
  const pausedSet = new Set(cleanPaused);
  const nowMs = Date.now();
  let updatedDraftCount = 0;

  const adminDb = getAdminFirestore();

  for (let i = 0; i < store.drafts.length; i++) {
    const draft = store.drafts[i];
    if (!draft.offerMeta?.linkedOfferId) continue;

    const offerId = draft.offerMeta.linkedOfferId;
    const nextExpires =
      params.offerExpiresMap && offerId in params.offerExpiresMap
        ? params.offerExpiresMap[offerId]
        : draft.offerMeta.offerExpiresAt;

    const expiredOrPaused =
      pausedSet.has(offerId) ||
      Boolean(nextExpires && Number.isFinite(Date.parse(nextExpires)) && Date.parse(nextExpires) <= nowMs);

    if (
      draft.offerMeta.offerExpiredOrPaused !== expiredOrPaused ||
      draft.offerMeta.offerExpiresAt !== nextExpires
    ) {
      const previousSnapshot = structuredClone(draft);
      const updatedCandidate: AutopilotArticleDraft = {
        ...draft,
        offerMeta: {
          ...draft.offerMeta,
          offerExpiresAt: nextExpires ?? null,
          offerExpiredOrPaused: expiredOrPaused,
        },
        updatedAt: new Date().toISOString(),
      };

      if (adminDb && draft.status === 'Published') {
        try {
          const synced = await updatePublishedArticleAtomicallyTx(adminDb, {
            updatedDraft: updatedCandidate,
            previousDraft: previousSnapshot,
            existingDrafts: store.drafts,
            knownBaselineSlugs: getArchivedBaselineSlugSet(),
            pausedOfferIds: pausedSet,
          });
          store.drafts[i] = synced;
        } catch {
          store.drafts[i] = updatedCandidate;
        }
      } else {
        store.drafts[i] = updatedCandidate;
      }
      updatedDraftCount += 1;
    }
  }

  await persistAutopilotStore(store);
  return {
    pausedOfferIds: cleanPaused,
    updatedDraftCount,
  };
}

export async function revalidateAndSaveDraftUpdate(
  draftId: string,
  updates: Partial<
    Pick<
      AutopilotArticleDraft,
      | 'title'
      | 'seoTitle'
      | 'seoDescription'
      | 'categoryLabel'
      | 'categorySlug'
      | 'excerpt'
      | 'bodyMarkdown'
      | 'keywords'
      | 'scheduledFor'
      | 'status'
      | 'firestoreArticleId'
      | 'firestoreSyncedAt'
      | 'offerMeta'
    >
  >
): Promise<{ ok: true; draft: AutopilotArticleDraft } | { ok: false; error: string; notFound?: boolean }> {
  const store = loadAutopilotStore();
  const draft = store.drafts.find((d) => d.id === draftId);
  if (!draft) {
    return { ok: false, error: 'Autopilot draft not found.', notFound: true };
  }

  const previousSnapshot: AutopilotArticleDraft = structuredClone(draft);
  const candidate: AutopilotArticleDraft = structuredClone(draft);

  if (typeof updates.title === 'string' && updates.title.trim()) {
    candidate.title = updates.title.trim().slice(0, 200);
  }
  if (typeof updates.seoTitle === 'string' && updates.seoTitle.trim()) {
    candidate.seoTitle = updates.seoTitle.trim().slice(0, 160);
  }
  if (typeof updates.seoDescription === 'string' && updates.seoDescription.trim()) {
    candidate.seoDescription = updates.seoDescription.trim().slice(0, 320);
  }
  if (updates.categoryLabel) {
    candidate.categoryLabel = updates.categoryLabel;
  }
  if (updates.categorySlug) {
    candidate.categorySlug = updates.categorySlug;
  }
  if (typeof updates.excerpt === 'string') {
    candidate.excerpt = updates.excerpt.trim().slice(0, 1100);
  }
  if (typeof updates.bodyMarkdown === 'string') {
    candidate.bodyMarkdown = updates.bodyMarkdown.trim().slice(0, 40000);
  }
  if (Array.isArray(updates.keywords)) {
    candidate.keywords = updates.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 10);
  }
  if (updates.scheduledFor !== undefined) {
    candidate.scheduledFor = updates.scheduledFor;
  }
  if (updates.firestoreArticleId !== undefined) {
    candidate.firestoreArticleId = updates.firestoreArticleId;
  }
  if (updates.firestoreSyncedAt !== undefined) {
    candidate.firestoreSyncedAt = updates.firestoreSyncedAt;
  }
  if (updates.offerMeta !== undefined) {
    candidate.offerMeta = updates.offerMeta;
  }
  if (updates.status && updates.status !== 'Published') {
    candidate.status = updates.status;
  }

  candidate.qualityCheck = runQualityAndSafetyAudit(
    candidate,
    store,
    Math.max(MIN_AI_PUBLISH_QUALITY_SCORE, store.settings.minQualityScore)
  );
  candidate.updatedAt = new Date().toISOString();

  // Safeguard 2: validate schema, transitions, and preserve publishedAt/expiresAt immutably
  try {
    const pausedOfferIds = buildPausedOfferSet(store);
    const validated = validateContentArticleForWrite(candidate, {
      existingDrafts: store.drafts,
      knownBaselineSlugs: getArchivedBaselineSlugSet(),
      previousDraft: previousSnapshot,
      pausedOfferIds,
    });

    const adminDb = getAdminFirestore();
    let finalRecord = validated;
    if (adminDb && (previousSnapshot.status === 'Published' || validated.status === 'Published')) {
      finalRecord = await updatePublishedArticleAtomicallyTx(adminDb, {
        updatedDraft: validated,
        previousDraft: previousSnapshot,
        existingDrafts: store.drafts,
        knownBaselineSlugs: getArchivedBaselineSlugSet(),
        pausedOfferIds,
      });
    }

    const idx = store.drafts.findIndex((d) => d.id === draftId);
    if (idx !== -1) {
      store.drafts[idx] = finalRecord;
    }
    await persistAutopilotStore(store);
    return { ok: true, draft: finalRecord };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Article update validation failed.',
    };
  }
}

export async function publishAutopilotDraft(
  draftId: string,
  _forceOwnerOverride = false
): Promise<{ ok: true; draft: AutopilotArticleDraft } | { ok: false; error: string; conflict?: boolean }> {
  const store = loadAutopilotStore();
  const draft = store.drafts.find((d) => d.id === draftId);
  if (!draft) {
    return { ok: false, error: 'Autopilot draft not found.' };
  }

  if (draft.status === 'Published') {
    return {
      ok: false,
      error: 'This article has already been published (duplicate publishing prevented).',
      conflict: true,
    };
  }

  if (draft.status === 'Rejected') {
    return {
      ok: false,
      error: 'Rejected drafts must be restored to Draft or Awaiting Approval before publishing.',
    };
  }

  const previousSnapshot: AutopilotArticleDraft = structuredClone(draft);
  const minScore = Math.max(MIN_AI_PUBLISH_QUALITY_SCORE, store.settings.minQualityScore);
  const reaudited = runQualityAndSafetyAudit(draft, store, minScore);
  const nowIso = new Date().toISOString();
  const isoWeekKey = getIsoWeekKeyEt(new Date(nowIso));
  const sourceType = draft.sourceType === 'manual' ? 'manual' : 'ai';

  try {
    // Safeguard 1: Owner-approved AI articles MUST still count toward the 3/week AI limit
    assertWeeklyAiQuotaAvailable({
      sourceType,
      quotaRecord: store.weeklyQuotas?.[isoWeekKey] ?? null,
      drafts: store.drafts,
      targetWeekKey: isoWeekKey,
      weeklyLimit: store.settings.weeklyAiLimit ?? store.settings.weeklyPublishLimit ?? 3,
    });

    const candidate: AutopilotArticleDraft = {
      ...draft,
      sourceType,
      qualityCheck: reaudited,
      status: 'Published',
      publishedAt: nowIso,
      expiresAt: computeExpiresAtIso(nowIso),
      updatedAt: nowIso,
      autoPublished: false,
      failureNote: null,
    };

    const pausedOfferIds = buildPausedOfferSet(store);
    const validated = validateContentArticleForWrite(candidate, {
      existingDrafts: store.drafts,
      knownBaselineSlugs: getArchivedBaselineSlugSet(),
      previousDraft: previousSnapshot,
      pausedOfferIds,
    });

    const adminDb = getAdminFirestore();
    let finalRecord = validated;
    if (adminDb) {
      finalRecord = await publishArticleAtomicallyTx(adminDb, {
        draft: validated,
        existingDrafts: store.drafts,
        knownBaselineSlugs: getArchivedBaselineSlugSet(),
        weeklyLimit: store.settings.weeklyAiLimit ?? store.settings.weeklyPublishLimit ?? 3,
        pausedOfferIds,
      });
    }

    const idx = store.drafts.findIndex((d) => d.id === draftId);
    if (idx !== -1) {
      store.drafts[idx] = finalRecord;
    }
    if (sourceType === 'ai') {
      recordAiQuotaIncrement(store, isoWeekKey, 1);
    }
    await persistAutopilotStore(store);

    return { ok: true, draft: finalRecord };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Publishing validation failed.';
    const lower = msg.toLowerCase();
    return {
      ok: false,
      error: msg,
      conflict:
        lower.includes('quota') ||
        lower.includes('limit reached') ||
        lower.includes('duplicate') ||
        lower.includes('already occupied'),
    };
  }
}

async function runScheduledSlotTick(): Promise<void> {
  const current = loadAutopilotStore();
  if (!current.settings.automationEnabled) return;
  if (isSchedulerRunning()) return;

  const now = new Date();
  const publishHourEt = current.settings.publishHourEt ?? DEFAULT_PUBLISH_HOUR_ET;
  if (!isWithinScheduledCatchUpWindowEt(now, publishHourEt, DEFAULT_CATCH_UP_HOURS)) {
    return;
  }

  const slotKey = getScheduledSlotKeyEt(now, publishHourEt);
  const isoWeekKey = getIsoWeekKeyEt(now);
  const weeklyLimit = Math.min(3, Math.max(1, current.settings.weeklyAiLimit ?? 3));

  // Prevent duplicate execution for this Mon/Wed/Fri 9 AM ET slot
  const localLock = current.schedulerLocks?.[slotKey];
  if (
    localLock?.status === 'completed' ||
    current.drafts.some((d) => d.scheduleSlotKey === slotKey && d.status !== 'Rejected')
  ) {
    return;
  }

  const aiPublishedThisWeek = Math.max(
    countAiPublishedInIsoWeek(current.drafts, isoWeekKey),
    current.weeklyQuotas?.[isoWeekKey]?.aiPublishedCount ?? 0
  );
  if (aiPublishedThisWeek >= weeklyLimit) {
    return;
  }

  const adminDb = getAdminFirestore();
  let acquiredLeaseId: string | null = null;
  if (adminDb) {
    const lease = await acquireSlotLeaseTx(adminDb, {
      slotKey,
      isoWeekKey,
      weeklyLimit,
    });
    if (!lease.acquired) {
      return;
    }
    acquiredLeaseId = lease.lock.leaseId;
  }

  const nextCategory = selectNextTargetCategory(
    current.drafts,
    current.settings.categoryRotationIndex ?? 0,
    now.getTime()
  );

  const log = await runAutopilotCycle({
    trigger: 'scheduled',
    discoverOnly: false,
    maxDraftsOverride: 1,
    targetCategory: nextCategory,
    scheduleSlotKey: slotKey,
  });

  if (adminDb && acquiredLeaseId) {
    try {
      const lockRef = adminDb.collection(FIRESTORE_AI_COLLECTIONS.aiSchedulerLocks).doc(slotKey);
      const snap = await lockRef.get();
      if (snap.exists && snap.data()?.status === 'running' && snap.data()?.leaseId === acquiredLeaseId) {
        await lockRef.update({
          status: log.status === 'failed' ? 'failed' : 'completed',
          outcome: log.autoPublishedCount > 0 ? 'published' : log.draftsGenerated > 0 ? 'awaiting-approval' : 'failed',
        });
      }
    } catch {
      // Non-fatal lock cleanup failure; lease TTL expires automatically
    }
  }
}

export async function startAutopilotScheduler(): Promise<void> {
  if (schedulerTimer) return;

  const store = loadAutopilotStore();
  if (store.settings.automationEnabled && !store.settings.nextRunAt) {
    store.settings.nextRunAt = computeNextScheduleIso(store);
    await persistAutopilotStore(store);
  }

  schedulerTimer = setInterval(() => {
    void runScheduledSlotTick();
  }, 60 * 1000);

  schedulerTimer.unref?.();
}

export function computeUpdatedScheduleAfterSettingsChange(
  store: AutopilotStoreState
): void {
  if (store.settings.automationEnabled) {
    store.settings.nextRunAt = computeNextScheduleIso(store);
  } else {
    store.settings.nextRunAt = null;
  }
}
