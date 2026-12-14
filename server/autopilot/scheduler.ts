import { generateArticleFromResearchItem, isGeminiConfigured } from './aiWriter.ts';
import { fetchFeedFromSource } from './feedMonitor.ts';
import { findClosestDuplicate, runQualityAndSafetyAudit } from './qualityGate.ts';
import {
  appendExecutionLog,
  countPublishedInWindow,
  loadAutopilotStore,
  saveAutopilotStore,
} from './store.ts';
import type {
  AutopilotArticleDraft,
  AutopilotExecutionLog,
  AutopilotStoreState,
  ResearchQueueItem,
} from './types.ts';

let activeRunPromise: Promise<AutopilotExecutionLog> | null = null;
let schedulerTimer: NodeJS.Timeout | null = null;

function computeNextRunIso(intervalMinutes: number): string {
  const safeMins = Math.max(15, Math.min(1440, intervalMinutes || 360));
  return new Date(Date.now() + safeMins * 60 * 1000).toISOString();
}

export function isSchedulerRunning(): boolean {
  return activeRunPromise !== null;
}

export async function runAutopilotCycle(options: {
  trigger: 'manual' | 'scheduled' | 'item-action';
  discoverOnly?: boolean;
  maxDraftsOverride?: number;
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
    store.settings.lastRunStatus = 'running';
    saveAutopilotStore(store);

    let sourcesChecked = 0;
    let topicsDiscovered = 0;
    let articlesResearched = 0;
    let draftsGenerated = 0;
    let autoPublishedCount = 0;
    let duplicatesSkipped = 0;
    let failedJobsCount = 0;
    const errors: string[] = [];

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

            const queueItem: ResearchQueueItem = {
              id: `rq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              sourceId: source.id,
              sourceName: source.name,
              sourceOrg: source.organization,
              sourceUrl: entry.sourceUrl,
              publishedAt: entry.publishedAt,
              headline: entry.headline,
              summarySnippet: entry.summarySnippet,
              suggestedCategory: entry.suggestedCategory,
              status: isDup ? 'duplicate-skipped' : 'queued',
              similarityScore: dup.similarityScore,
              duplicateOfTitle: dup.duplicateOfTitle,
              draftId: null,
              error: null,
              discoveredAt: new Date().toISOString(),
            };

            store.researchQueue.unshift(queueItem);
            if (isDup) {
              duplicatesSkipped += 1;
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

      // Trim queue responsibly to most recent 150 items
      store.researchQueue = store.researchQueue.slice(0, 150);

      // Step 2: Research & Generate drafts if not discover-only
      if (!options.discoverOnly) {
        const targetCount = Math.max(
          0,
          Math.min(5, options.maxDraftsOverride ?? store.settings.maxDraftsPerRun)
        );

        const queuedCandidates = store.researchQueue
          .filter((q) => q.status === 'queued')
          .slice(0, targetCount);

        if (queuedCandidates.length > 0 && !isGeminiConfigured()) {
          failedJobsCount += queuedCandidates.length;
          errors.push(
            'GEMINI_API_KEY is not configured. Discovered feed topics were queued, but AI article research and drafting could not run.'
          );
        } else if (queuedCandidates.length > 0) {
          for (const candidate of queuedCandidates) {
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
              applyPublishingPolicyToDraft(draft, store);

              store.drafts.unshift(draft);
              candidate.status = 'drafted';
              candidate.draftId = draft.id;
              draftsGenerated += 1;
              if (draft.status === 'Published' && draft.autoPublished) {
                autoPublishedCount += 1;
              }
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err);
              candidate.status = 'failed';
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
          : sourcesChecked > 0 && (topicsDiscovered > 0 || draftsGenerated > 0 || errors.length < enabledSources.length)
          ? 'partial'
          : 'failed';

      const summaryMessage = options.discoverOnly
        ? `Monitored ${sourcesChecked} source(s): discovered ${topicsDiscovered} new topic(s), skipped ${duplicatesSkipped} duplicate(s)${failedJobsCount ? `, ${failedJobsCount} error(s)` : ''}.`
        : `Checked ${sourcesChecked} source(s), queued ${topicsDiscovered} topic(s), generated ${draftsGenerated} draft(s), auto-published ${autoPublishedCount}${failedJobsCount ? `, ${failedJobsCount} failed job(s)` : ''}.`;

      store.settings.lastRunAt = finishedAt;
      store.settings.lastRunStatus = status;
      store.settings.lastRunMessage = summaryMessage;
      if (store.settings.automationEnabled) {
        store.settings.nextRunAt = computeNextRunIso(store.settings.intervalMinutes);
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
      saveAutopilotStore(store);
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
      saveAutopilotStore(store);
      return logEntry;
    } finally {
      activeRunPromise = null;
    }
  })();

  return activeRunPromise;
}

export function applyPublishingPolicyToDraft(
  draft: AutopilotArticleDraft,
  store: AutopilotStoreState
): void {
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

  // Controlled Auto-Publish mode: strict gates + daily/weekly limits
  const publishedToday = countPublishedInWindow(store.drafts, 24);
  const publishedThisWeek = countPublishedInWindow(store.drafts, 24 * 7);
  const underDailyCap = publishedToday < Math.max(1, store.settings.dailyPublishLimit);
  const underWeeklyCap = publishedThisWeek < Math.max(1, store.settings.weeklyPublishLimit);

  const highRiskHeld =
    store.settings.requireApprovalForHighRisk && draft.qualityCheck.riskLevel === 'high';

  if (
    draft.qualityCheck.passed &&
    !draft.qualityCheck.requiresOwnerApproval &&
    !highRiskHeld &&
    underDailyCap &&
    underWeeklyCap
  ) {
    draft.status = 'Published';
    draft.publishedAt = new Date().toISOString();
    draft.autoPublished = true;
    draft.failureNote = null;
  } else {
    draft.status = 'Awaiting Approval';
    draft.autoPublished = false;
    if (!underDailyCap || !underWeeklyCap) {
      draft.failureNote = 'Held in approval queue because daily or weekly publishing limit was reached.';
    } else if (highRiskHeld || draft.qualityCheck.requiresOwnerApproval) {
      draft.failureNote = 'Held for owner approval by the financial safety & accuracy gate.';
    }
  }
}

export async function generateDraftForSpecificItem(
  itemId: string
): Promise<{ ok: true; draft: AutopilotArticleDraft } | { ok: false; error: string }> {
  if (!isGeminiConfigured()) {
    return {
      ok: false,
      error:
        'GEMINI_API_KEY is not configured in the server environment. Please configure GEMINI_API_KEY to run AI research and drafting.',
    };
  }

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

  const startedAt = new Date().toISOString();
  item.status = 'researching';
  item.error = null;
  saveAutopilotStore(store);

  try {
    const related = store.researchQueue.filter(
      (other) =>
        other.id !== item.id &&
        other.suggestedCategory === item.suggestedCategory &&
        other.status !== 'failed'
    );
    const draft = await generateArticleFromResearchItem(item, related, store);
    applyPublishingPolicyToDraft(draft, store);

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
    saveAutopilotStore(store);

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
    saveAutopilotStore(store);
    return { ok: false, error: msg };
  }
}

export function revalidateAndSaveDraftUpdate(
  draftId: string,
  updates: Partial<
    Pick<
      AutopilotArticleDraft,
      'title' | 'seoTitle' | 'seoDescription' | 'categoryLabel' | 'categorySlug' | 'excerpt' | 'bodyMarkdown' | 'keywords' | 'scheduledFor' | 'status' | 'firestoreArticleId' | 'firestoreSyncedAt'
    >
  >
): { ok: true; draft: AutopilotArticleDraft } | { ok: false; error: string } {
  const store = loadAutopilotStore();
  const draft = store.drafts.find((d) => d.id === draftId);
  if (!draft) {
    return { ok: false, error: 'Autopilot draft not found.' };
  }

  if (typeof updates.title === 'string' && updates.title.trim()) {
    draft.title = updates.title.trim().slice(0, 200);
  }
  if (typeof updates.seoTitle === 'string' && updates.seoTitle.trim()) {
    draft.seoTitle = updates.seoTitle.trim().slice(0, 120);
  }
  if (typeof updates.seoDescription === 'string' && updates.seoDescription.trim()) {
    draft.seoDescription = updates.seoDescription.trim().slice(0, 320);
  }
  if (updates.categoryLabel) {
    draft.categoryLabel = updates.categoryLabel;
  }
  if (updates.categorySlug) {
    draft.categorySlug = updates.categorySlug;
  }
  if (typeof updates.excerpt === 'string') {
    draft.excerpt = updates.excerpt.trim().slice(0, 1100);
  }
  if (typeof updates.bodyMarkdown === 'string') {
    draft.bodyMarkdown = updates.bodyMarkdown.trim().slice(0, 24000);
  }
  if (Array.isArray(updates.keywords)) {
    draft.keywords = updates.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 10);
  }
  if (updates.scheduledFor !== undefined) {
    draft.scheduledFor = updates.scheduledFor;
  }
  if (updates.firestoreArticleId !== undefined) {
    draft.firestoreArticleId = updates.firestoreArticleId;
  }
  if (updates.firestoreSyncedAt !== undefined) {
    draft.firestoreSyncedAt = updates.firestoreSyncedAt;
  }
  if (updates.status && updates.status !== 'Published') {
    draft.status = updates.status;
  }

  draft.qualityCheck = runQualityAndSafetyAudit(draft, store, store.settings.minQualityScore);
  draft.updatedAt = new Date().toISOString();
  saveAutopilotStore(store);

  return { ok: true, draft };
}

export function publishAutopilotDraft(
  draftId: string,
  forceOwnerOverride = false
): { ok: true; draft: AutopilotArticleDraft } | { ok: false; error: string } {
  const store = loadAutopilotStore();
  const draft = store.drafts.find((d) => d.id === draftId);
  if (!draft) {
    return { ok: false, error: 'Autopilot draft not found.' };
  }

  // Single-publish enforcement
  if (draft.status === 'Published') {
    return { ok: false, error: 'This article has already been published (duplicate publishing prevented).' };
  }

  draft.qualityCheck = runQualityAndSafetyAudit(draft, store, store.settings.minQualityScore);
  if (draft.qualityCheck.blockingIssues.length > 0 && !forceOwnerOverride) {
    return {
      ok: false,
      error: `Quality gate blocked publish: ${draft.qualityCheck.blockingIssues[0]}`,
    };
  }

  draft.status = 'Published';
  draft.publishedAt = new Date().toISOString();
  draft.updatedAt = draft.publishedAt;
  draft.autoPublished = false;
  draft.failureNote = null;
  saveAutopilotStore(store);

  return { ok: true, draft };
}

export function startAutopilotScheduler(): void {
  if (schedulerTimer) return;

  const store = loadAutopilotStore();
  if (store.settings.automationEnabled && !store.settings.nextRunAt) {
    store.settings.nextRunAt = computeNextRunIso(store.settings.intervalMinutes);
    saveAutopilotStore(store);
  }

  schedulerTimer = setInterval(() => {
    const current = loadAutopilotStore();
    if (!current.settings.automationEnabled) return;
    if (isSchedulerRunning()) return;

    const nextMs = current.settings.nextRunAt ? Date.parse(current.settings.nextRunAt) : 0;
    if (!Number.isFinite(nextMs) || Date.now() >= nextMs) {
      void runAutopilotCycle({ trigger: 'scheduled', discoverOnly: false });
    }
  }, 60 * 1000);

  schedulerTimer.unref?.();
}

export function computeUpdatedScheduleAfterSettingsChange(
  store: AutopilotStoreState
): void {
  if (store.settings.automationEnabled) {
    store.settings.nextRunAt = computeNextRunIso(store.settings.intervalMinutes);
  } else {
    store.settings.nextRunAt = null;
  }
}
