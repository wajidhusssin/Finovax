import express from 'express';
import { isGeminiConfigured } from './aiWriter.ts';
import { requireOwnerApiAuth } from './authGuard.ts';
import {
  buildAndValidatePublicArticleRecord,
  countAiPublishedInIsoWeek,
  MAX_AI_WEEKLY_QUOTA,
  MIN_AI_PUBLISH_QUALITY_SCORE,
} from './backendValidator.ts';
import { getArchivedBaselineArticles } from './baselineArchive.ts';
import { fetchFeedFromSource, validateSafeExternalUrl } from './feedMonitor.ts';
import {
  getAdminFirestoreStatus,
  createMissingAutopilotSettingsDocument,
  testAdminFirestoreRead,
  loadSecuritySettingsFromAdminFirestore,
  saveSecuritySettingsToAdminFirestore,
} from './firestoreStore.ts';
import {
  DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS,
  sanitizeAdminAutoLogoutSettings,
  validateAdminAutoLogoutInput,
} from '../../src/utils/adminSecuritySettings.ts';
import {
  clearAdminSessionCookie,
  listOwnerAdminSessions,
  registerOrResumeAdminSession,
  resolveTrustedClientIp,
  revokeAllOtherOwnerSessions,
  revokeSingleAdminSession,
  setAdminSessionCookie,
  toPublicAdminSessionView,
  touchAdminSessionActivity,
  type AdminSessionRecord,
} from './sessionManager.ts';
import {
  computeCategoryCoverageStats,
  DEFAULT_PUBLISH_HOUR_ET,
  getIsoWeekKeyEt,
  getNextScheduledSlotEt,
  MAX_PUBLIC_ARTICLE_AGE_DAYS,
} from './freshness.ts';
import {
  computeUpdatedScheduleAfterSettingsChange,
  createManualArticle,
  generateAndStoreOfferArticle,
  generateDraftForSpecificItem,
  isSchedulerRunning,
  publishAutopilotDraft,
  revalidateAndSaveDraftUpdate,
  runAutopilotCycle,
  syncOfferStatesWithStore,
} from './scheduler.ts';
import {
  countPublishedInWindow,
  getAllPublishedOwnerArticles,
  getFreshPublicArticles,
  loadAutopilotStore,
  persistAutopilotStore,
} from './store.ts';
import {
  type AutopilotSource,
  CATEGORY_LABEL_TO_SLUG,
  type FinancialCategoryLabel,
  type PublishingMode,
  type SourceFeedType,
  VALID_FINANCIAL_CATEGORIES,
} from './types.ts';

async function persistRouteStore(
  store: ReturnType<typeof loadAutopilotStore>,
  res: express.Response,
  persistStore: typeof persistAutopilotStore
): Promise<boolean> {
  try {
    await persistStore(store);
    return true;
  } catch {
    res.status(503).json({
      ok: false,
      error: 'Durable storage is unavailable. The change was not confirmed as saved; please retry after storage recovers.',
    });
    return false;
  }
}

export function createAutopilotRouter(options: { persistStore?: typeof persistAutopilotStore } = {}): express.Router {
  const router = express.Router();
  const persistStore = options.persistStore || persistAutopilotStore;

  // Public read-only endpoint returning ONLY published articles strictly within the latest 10 days (no ownerId, no drafts)
  router.get('/public/published', (_req, res) => {
    const store = loadAutopilotStore();
    const pausedSet = new Set(store.pausedOfferIds || []);
    const nowMs = Date.now();
    const published = getFreshPublicArticles(MAX_PUBLIC_ARTICLE_AGE_DAYS, nowMs).map((d) =>
      buildAndValidatePublicArticleRecord(d, false, nowMs, pausedSet)
    );
    res.json({ ok: true, articles: published });
  });

  // Protect all owner Autopilot routes
  router.use('/autopilot', requireOwnerApiAuth);

  // Owner-only, strictly read-only Firebase Admin Firestore connectivity check.
  router.get('/autopilot/firestore-health', async (_req, res) => {
    const status = getAdminFirestoreStatus();
    if (!status.adminSdkConfigured) {
      res.status(503).json({
        ok: false,
        configured: false,
        reachable: false,
        error: status.initError || 'Firebase Admin SDK is not configured.',
      });
      return;
    }

    const result = await testAdminFirestoreRead();
    res.status(result.reachable ? 200 : 503).json({
      ok: result.reachable,
      configured: true,
      reachable: result.reachable,
      ...(result.reachable ? { settingsDocumentExists: result.settingsDocumentExists } : { error: result.error }),
      readOnly: true,
    });
  });

  // Explicit owner action: create ONLY the missing settings document, never overwrite it.
  router.post('/autopilot/firestore/initialize-settings', async (_req, res) => {
    try {
      const result = await createMissingAutopilotSettingsDocument(loadAutopilotStore().settings);
      res.status(result.created ? 201 : 200).json({
        ok: true,
        created: result.created,
        alreadyExists: !result.created,
        automationEnabled: false,
        mode: 'Approval',
      });
    } catch {
      res.status(503).json({
        ok: false,
        error: 'Unable to initialize the missing autopilot settings document. No other Firestore records were changed.',
      });
    }
  });

  // Owner-only private endpoint for reading the 6 hidden baseline articles
  router.get('/autopilot/archived-baseline', (_req, res) => {
    res.json({
      ok: true,
      articles: getArchivedBaselineArticles(),
    });
  });

  router.get('/autopilot/overview', async (_req, res) => {
    const store = loadAutopilotStore();
    const remoteSecurity = await loadSecuritySettingsFromAdminFirestore();
    if (remoteSecurity) {
      store.settings.security = remoteSecurity;
    } else {
      store.settings.security = sanitizeAdminAutoLogoutSettings(
        store.settings.security ?? DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS
      );
    }
    const isoWeekKey = getIsoWeekKeyEt();
    const aiPublishedThisWeek = countAiPublishedInIsoWeek(store.drafts, isoWeekKey);
    const allPublishedOwner = getAllPublishedOwnerArticles();
    const freshPublic = getFreshPublicArticles(MAX_PUBLIC_ARTICLE_AGE_DAYS);
    const adminStatus = getAdminFirestoreStatus();
    const nextScheduledSlot = getNextScheduledSlotEt(
      new Date(),
      store.settings.publishHourEt ?? DEFAULT_PUBLISH_HOUR_ET
    );

    const effectiveWeeklyAiPublished = Math.max(
      aiPublishedThisWeek,
      store.weeklyQuotas?.[isoWeekKey]?.aiPublishedCount ?? 0
    );

    const metrics = {
      sourcesMonitored: store.sources.filter((s) => s.enabled).length,
      totalSources: store.sources.length,
      newTopicsDiscovered: store.researchQueue.filter((q) => q.status === 'queued').length,
      articlesResearched: store.researchQueue.filter(
        (q) => q.status === 'drafted' || q.status === 'researching'
      ).length,
      draftsGenerated: store.drafts.length,
      awaitingApproval: store.drafts.filter((d) => d.status === 'Awaiting Approval').length,
      articlesPublished: allPublishedOwner.length,
      freshPublicCount: freshPublic.length,
      expiredHiddenCount: Math.max(0, allPublishedOwner.length - freshPublic.length),
      publishedToday: countPublishedInWindow(store.drafts, 24),
      publishedThisWeek: effectiveWeeklyAiPublished,
      failedJobs:
        store.researchQueue.filter((q) => q.status === 'failed').length +
        store.sources.filter((s) => s.enabled && s.lastStatus === 'error').length,
      lastAutomationRun: store.settings.lastRunAt,
      nextScheduledRun: store.settings.automationEnabled
        ? store.settings.nextRunAt || nextScheduledSlot.scheduledAtIso
        : null,
    };

    res.json({
      ok: true,
      aiConfigured: isGeminiConfigured(),
      adminSdkConfigured: adminStatus.adminSdkConfigured,
      schedulerRunning: isSchedulerRunning(),
      archivedBaselineCount: getArchivedBaselineArticles().length,
      pausedOfferIds: store.pausedOfferIds || [],
      nextScheduledSlot,
      weeklyAiQuota: {
        isoWeekKey,
        aiPublishedCount: effectiveWeeklyAiPublished,
        limit: Math.min(MAX_AI_WEEKLY_QUOTA, store.settings.weeklyAiLimit ?? MAX_AI_WEEKLY_QUOTA),
      },
      categoryCoverage: computeCategoryCoverageStats(store.drafts),
      metrics,
      settings: store.settings,
      sources: store.sources,
      researchQueue: store.researchQueue,
      drafts: store.drafts,
      logs: store.logs,
    });
  });

  router.post('/autopilot/sync-known-articles', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const articles = Array.isArray(body.articles) ? body.articles : [];
    const store = loadAutopilotStore();
    const map = new Map<string, { title: string; slug: string }>();
    for (const existing of store.knownExternalArticles) {
      map.set(existing.slug, existing);
    }
    for (const item of articles) {
      if (item && typeof item.title === 'string' && typeof item.slug === 'string') {
        const cleanSlug = item.slug.trim().toLowerCase();
        const cleanTitle = item.title.trim();
        if (cleanSlug && cleanTitle) {
          map.set(cleanSlug, { title: cleanTitle, slug: cleanSlug });
        }
      }
    }
    store.knownExternalArticles = Array.from(map.values()).slice(0, 300);
    if (!(await persistRouteStore(store, res, persistStore))) return;
    res.json({ ok: true, count: store.knownExternalArticles.length });
  });

  router.post('/autopilot/run', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const discoverOnly = Boolean(body.discoverOnly);
    const maxDraftsOverride =
      typeof body.maxDrafts === 'number' ? body.maxDrafts : undefined;

    const log = await runAutopilotCycle({
      trigger: 'manual',
      discoverOnly,
      maxDraftsOverride,
    });
    res.json({
      ok: log.status !== 'failed',
      log,
      aiConfigured: isGeminiConfigured(),
    });
  });

  router.post('/autopilot/research/:id/generate', async (req, res) => {
    const result = await generateDraftForSpecificItem(req.params.id);
    if (!result.ok) {
      res.status(result.error.includes('GEMINI_API_KEY') ? 503 : 400).json(result);
      return;
    }
    res.json({ ok: true, draft: result.draft });
  });

  router.post('/autopilot/offer-articles/generate', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const categoryLabel = VALID_FINANCIAL_CATEGORIES.includes(
      body.categoryLabel as FinancialCategoryLabel
    )
      ? (body.categoryLabel as FinancialCategoryLabel)
      : undefined;

    const result = await generateAndStoreOfferArticle({
      linkedOfferId: typeof body.linkedOfferId === 'string' ? body.linkedOfferId.trim() : null,
      providerName: typeof body.providerName === 'string' ? body.providerName : '',
      productName: typeof body.productName === 'string' ? body.productName : '',
      categoryLabel,
      companyUrl: typeof body.companyUrl === 'string' ? body.companyUrl : '',
      offerLandingUrl: typeof body.offerLandingUrl === 'string' ? body.offerLandingUrl : '',
      affiliateTrackingUrl:
        typeof body.affiliateTrackingUrl === 'string' ? body.affiliateTrackingUrl : '',
      offerExpiresAt:
        typeof body.offerExpiresAt === 'string' && body.offerExpiresAt.trim()
          ? body.offerExpiresAt.trim()
          : null,
      targetAudienceHint:
        typeof body.targetAudienceHint === 'string' ? body.targetAudienceHint : undefined,
      notes: typeof body.notes === 'string' ? body.notes : undefined,
    });

    if (!result.ok) {
      res.status(result.error.includes('GEMINI_API_KEY') ? 503 : 400).json(result);
      return;
    }
    res.status(201).json({ ok: true, draft: result.draft });
  });

  router.post('/autopilot/manual-articles', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const categoryLabel = VALID_FINANCIAL_CATEGORIES.includes(
      body.categoryLabel as FinancialCategoryLabel
    )
      ? (body.categoryLabel as FinancialCategoryLabel)
      : 'Personal Loans';

    const result = await createManualArticle({
      title: typeof body.title === 'string' ? body.title : '',
      slug: typeof body.slug === 'string' ? body.slug : undefined,
      categoryLabel,
      excerpt: typeof body.excerpt === 'string' ? body.excerpt : '',
      bodyMarkdown: typeof body.bodyMarkdown === 'string' ? body.bodyMarkdown : '',
      seoTitle: typeof body.seoTitle === 'string' ? body.seoTitle : undefined,
      seoDescription: typeof body.seoDescription === 'string' ? body.seoDescription : undefined,
      keywords: Array.isArray(body.keywords) ? body.keywords : undefined,
      keyTakeaways: Array.isArray(body.keyTakeaways) ? body.keyTakeaways : undefined,
      sourceReferences: Array.isArray(body.sourceReferences) ? body.sourceReferences : undefined,
      offerMeta: body.offerMeta && typeof body.offerMeta === 'object' ? body.offerMeta : null,
      publishNow: Boolean(body.publishNow),
    });

    if (!result.ok) {
      res.status(result.conflict ? 409 : 400).json(result);
      return;
    }
    res.status(201).json({ ok: true, draft: result.draft });
  });

  router.post('/autopilot/offer-states/sync', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const pausedOfferIds = Array.isArray(body.pausedOfferIds)
      ? body.pausedOfferIds.map((id: unknown) => String(id))
      : [];
    const offerExpiresMap =
      body.offerExpiresMap && typeof body.offerExpiresMap === 'object'
        ? (body.offerExpiresMap as Record<string, string | null>)
        : undefined;

    const result = await syncOfferStatesWithStore({
      pausedOfferIds,
      offerExpiresMap,
    });
    res.json({ ok: true, ...result });
  });

  router.post('/autopilot/sources', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const organization = typeof body.organization === 'string' ? body.organization.trim() : '';
    const url = typeof body.url === 'string' ? body.url.trim() : '';
    const type = (body.type as SourceFeedType) || 'rss';
    const defaultCategory = VALID_FINANCIAL_CATEGORIES.includes(
      body.defaultCategory as FinancialCategoryLabel
    )
      ? (body.defaultCategory as FinancialCategoryLabel)
      : 'Personal Loans';

    if (name.length < 3 || organization.length < 2) {
      res.status(400).json({ ok: false, error: 'Source name and organization are required.' });
      return;
    }

    if (!['rss', 'atom', 'federal-register-json', 'treasury-fiscal-json'].includes(type)) {
      res.status(400).json({ ok: false, error: 'Invalid feed type.' });
      return;
    }

    try {
      await validateSafeExternalUrl(url);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid or blocked source URL.',
      });
      return;
    }

    const store = loadAutopilotStore();
    const source: AutopilotSource = {
      id: `src-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.slice(0, 120),
      organization: organization.slice(0, 140),
      url,
      type,
      enabled: body.enabled !== false,
      defaultCategory,
      trustTier: url.includes('.gov') ? 'official-gov' : 'reputable-us-media',
      respectRobotsTxt: body.respectRobotsTxt !== false,
      lastCheckedAt: null,
      lastStatus: 'never',
      lastError: null,
      itemsDiscoveredCount: 0,
    };

    store.sources.unshift(source);
    if (!(await persistRouteStore(store, res, persistStore))) return;
    res.status(201).json({ ok: true, source });
  });

  router.put('/autopilot/sources/:id', async (req, res) => {
    const store = loadAutopilotStore();
    const source = store.sources.find((s) => s.id === req.params.id);
    if (!source) {
      res.status(404).json({ ok: false, error: 'Source not found.' });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (typeof body.url === 'string' && body.url.trim() !== source.url) {
      try {
        await validateSafeExternalUrl(body.url.trim());
        source.url = body.url.trim();
      } catch (err) {
        res.status(400).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Invalid source URL.',
        });
        return;
      }
    }

    if (typeof body.name === 'string' && body.name.trim().length >= 3) {
      source.name = body.name.trim().slice(0, 120);
    }
    if (typeof body.organization === 'string' && body.organization.trim().length >= 2) {
      source.organization = body.organization.trim().slice(0, 140);
    }
    if (
      typeof body.type === 'string' &&
      ['rss', 'atom', 'federal-register-json', 'treasury-fiscal-json'].includes(body.type)
    ) {
      source.type = body.type as SourceFeedType;
    }
    if (typeof body.enabled === 'boolean') {
      source.enabled = body.enabled;
    }
    if (typeof body.respectRobotsTxt === 'boolean') {
      source.respectRobotsTxt = body.respectRobotsTxt;
    }
    if (VALID_FINANCIAL_CATEGORIES.includes(body.defaultCategory as FinancialCategoryLabel)) {
      source.defaultCategory = body.defaultCategory as FinancialCategoryLabel;
    }

    if (!(await persistRouteStore(store, res, persistStore))) return;
    res.json({ ok: true, source });
  });

  router.post('/autopilot/sources/:id/test', async (req, res) => {
    const store = loadAutopilotStore();
    const source = store.sources.find((s) => s.id === req.params.id);
    if (!source) {
      res.status(404).json({ ok: false, error: 'Source not found.' });
      return;
    }

    try {
      const items = await fetchFeedFromSource(source);
      source.lastCheckedAt = new Date().toISOString();
      source.lastStatus = 'ok';
      source.lastError = null;
      source.itemsDiscoveredCount = items.length;
      if (!(await persistRouteStore(store, res, persistStore))) return;
      res.json({ ok: true, source, itemCount: items.length, sampleHeadlines: items.slice(0, 3) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      source.lastCheckedAt = new Date().toISOString();
      source.lastStatus = 'error';
      source.lastError = msg;
      if (!(await persistRouteStore(store, res, persistStore))) return;
      res.status(502).json({ ok: false, error: msg, source });
    }
  });

  router.delete('/autopilot/sources/:id', async (req, res) => {
    const store = loadAutopilotStore();
    const before = store.sources.length;
    store.sources = store.sources.filter((s) => s.id !== req.params.id);
    if (store.sources.length === before) {
      res.status(404).json({ ok: false, error: 'Source not found.' });
      return;
    }
    if (!(await persistRouteStore(store, res, persistStore))) return;
    res.json({ ok: true });
  });

  router.put('/autopilot/drafts/:id', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const categoryLabel = VALID_FINANCIAL_CATEGORIES.includes(
      body.categoryLabel as FinancialCategoryLabel
    )
      ? (body.categoryLabel as FinancialCategoryLabel)
      : undefined;

    const result = await revalidateAndSaveDraftUpdate(req.params.id, {
      ...(typeof body.title === 'string' ? { title: body.title } : {}),
      ...(typeof body.seoTitle === 'string' ? { seoTitle: body.seoTitle } : {}),
      ...(typeof body.seoDescription === 'string' ? { seoDescription: body.seoDescription } : {}),
      ...(categoryLabel
        ? { categoryLabel, categorySlug: CATEGORY_LABEL_TO_SLUG[categoryLabel] }
        : {}),
      ...(typeof body.excerpt === 'string' ? { excerpt: body.excerpt } : {}),
      ...(typeof body.bodyMarkdown === 'string' ? { bodyMarkdown: body.bodyMarkdown } : {}),
      ...(Array.isArray(body.keywords) ? { keywords: body.keywords } : {}),
      ...(body.scheduledFor !== undefined ? { scheduledFor: body.scheduledFor } : {}),
      ...(body.firestoreArticleId !== undefined
        ? { firestoreArticleId: body.firestoreArticleId }
        : {}),
      ...(body.firestoreSyncedAt !== undefined
        ? { firestoreSyncedAt: body.firestoreSyncedAt }
        : {}),
      ...(body.offerMeta !== undefined ? { offerMeta: body.offerMeta } : {}),
      ...(body.status && ['Draft', 'Awaiting Approval', 'Approved', 'Rejected'].includes(body.status)
        ? { status: body.status }
        : {}),
    });

    if (!result.ok) {
      res.status(result.notFound ? 404 : 400).json(result);
      return;
    }
    res.json({ ok: true, draft: result.draft });
  });

  router.post('/autopilot/drafts/:id/publish', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const result = await publishAutopilotDraft(req.params.id, Boolean(body.ownerOverride));
    if (!result.ok) {
      res.status(result.conflict ? 409 : 400).json(result);
      return;
    }
    res.json({ ok: true, draft: result.draft });
  });

  router.delete('/autopilot/drafts/:id', (_req, res) => {
    res.status(403).json({
      ok: false,
      error:
        'Historical article records are preserved permanently and cannot be deleted from this endpoint. Update status to Rejected or Draft instead.',
    });
  });

  router.put('/autopilot/settings', async (req, res) => {
    const store = loadAutopilotStore();
    const body = req.body && typeof req.body === 'object' ? req.body : {};

    if (typeof body.automationEnabled === 'boolean') {
      store.settings.automationEnabled = body.automationEnabled;
    }
    if (
      typeof body.mode === 'string' &&
      ['Manual', 'Approval', 'Controlled Auto-Publish'].includes(body.mode)
    ) {
      store.settings.mode = body.mode as PublishingMode;
    }
    if (typeof body.intervalMinutes === 'number' && Number.isFinite(body.intervalMinutes)) {
      store.settings.intervalMinutes = Math.max(15, Math.min(1440, Math.round(body.intervalMinutes)));
    }
    if (typeof body.dailyPublishLimit === 'number' && Number.isFinite(body.dailyPublishLimit)) {
      store.settings.dailyPublishLimit = Math.max(1, Math.min(3, Math.round(body.dailyPublishLimit)));
    }
    if (typeof body.weeklyPublishLimit === 'number' && Number.isFinite(body.weeklyPublishLimit)) {
      const clamped = Math.max(1, Math.min(MAX_AI_WEEKLY_QUOTA, Math.round(body.weeklyPublishLimit)));
      store.settings.weeklyPublishLimit = clamped;
      store.settings.weeklyAiLimit = clamped;
    }
    if (typeof body.weeklyAiLimit === 'number' && Number.isFinite(body.weeklyAiLimit)) {
      const clamped = Math.max(1, Math.min(MAX_AI_WEEKLY_QUOTA, Math.round(body.weeklyAiLimit)));
      store.settings.weeklyAiLimit = clamped;
      store.settings.weeklyPublishLimit = clamped;
    }
    if (typeof body.preferredPublishHourUtc === 'number' && Number.isFinite(body.preferredPublishHourUtc)) {
      store.settings.preferredPublishHourUtc = Math.max(0, Math.min(23, Math.round(body.preferredPublishHourUtc)));
    }
    store.settings.timezone = 'America/New_York';
    store.settings.publicDisplayDays = MAX_PUBLIC_ARTICLE_AGE_DAYS;
    store.settings.hideBaselineArticles = true;
    if (typeof body.requireApprovalForHighRisk === 'boolean') {
      store.settings.requireApprovalForHighRisk = body.requireApprovalForHighRisk;
    }
    if (typeof body.autoInternalLinking === 'boolean') {
      store.settings.autoInternalLinking = body.autoInternalLinking;
    }
    if (typeof body.minQualityScore === 'number' && Number.isFinite(body.minQualityScore)) {
      store.settings.minQualityScore = Math.max(
        MIN_AI_PUBLISH_QUALITY_SCORE,
        Math.min(95, Math.round(body.minQualityScore))
      );
    }
    if (typeof body.maxDraftsPerRun === 'number' && Number.isFinite(body.maxDraftsPerRun)) {
      store.settings.maxDraftsPerRun = Math.max(1, Math.min(3, Math.round(body.maxDraftsPerRun)));
    }
    if (body.security !== undefined) {
      const validation = validateAdminAutoLogoutInput(body.security);
      if (!validation.ok || !validation.settings) {
        res.status(400).json({ ok: false, error: validation.error || 'Invalid security settings.' });
        return;
      }
      store.settings.security = {
        ...validation.settings,
        updatedAt: new Date().toISOString(),
      };
    }

    computeUpdatedScheduleAfterSettingsChange(store);
    if (!(await persistRouteStore(store, res, persistStore))) return;

    res.json({ ok: true, settings: store.settings });
  });

  router.get('/autopilot/security-settings', async (_req, res) => {
    const store = loadAutopilotStore();
    const remoteSecurity = await loadSecuritySettingsFromAdminFirestore();
    const securitySettings = sanitizeAdminAutoLogoutSettings(
      remoteSecurity ?? store.settings.security ?? DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS
    );
    store.settings.security = securitySettings;
    res.json({
      ok: true,
      securitySettings,
      source: remoteSecurity ? 'firestore-admin' : 'autopilot-store',
    });
  });

  router.put('/autopilot/security-settings', async (req, res) => {
    const validation = validateAdminAutoLogoutInput(req.body);
    if (!validation.ok || !validation.settings) {
      res.status(400).json({
        ok: false,
        error: validation.error || 'Invalid automatic logout settings.',
      });
      return;
    }

    const stamped = {
      ...validation.settings,
      updatedAt: new Date().toISOString(),
    };

    const store = loadAutopilotStore();
    store.settings.security = stamped;
    if (!(await persistRouteStore(store, res, persistStore))) return;

    try {
      await saveSecuritySettingsToAdminFirestore(stamped);
    } catch {
      // Non-blocking if Admin Firestore is unconfigured in local/test runtime; server store persisted atomically
    }

    res.json({
      ok: true,
      securitySettings: stamped,
    });
  });

  // ------------------------------------------------------------------
  // Admin Active Sessions Monitor & Remote Session Termination
  // ------------------------------------------------------------------
  router.post('/autopilot/sessions/register', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const ownerUid = String(res.locals.verifiedOwnerUid || '');
    const authMode = res.locals.authMode === 'firebase' ? 'firebase' : 'demo-local';
    const firebaseAuthTime =
      typeof res.locals.firebaseAuthTime === 'number' ? res.locals.firebaseAuthTime : null;

    const result = await registerOrResumeAdminSession({
      req,
      ownerUid,
      authMode,
      firebaseAuthTime,
      rememberMe: Boolean(body.rememberMe),
    });

    if (!result.ok) {
      clearAdminSessionCookie(req, res);
      res.status(result.status).json({
        ok: false,
        code: result.code,
        error: result.error,
      });
      return;
    }

    if (result.sessionToken) {
      setAdminSessionCookie(req, res, result.sessionToken, result.ttlMs);
    }

    res.json({
      ok: true,
      createdNew: result.createdNew,
      currentSession: toPublicAdminSessionView(result.session, result.session.sessionId),
      sessionToken: result.sessionToken,
    });
  });

  router.get('/autopilot/sessions', async (_req, res) => {
    const ownerUid = String(res.locals.verifiedOwnerUid || '');
    const current = res.locals.adminSession as AdminSessionRecord | undefined;
    if (!current) {
      res.status(401).json({
        ok: false,
        code: 'SESSION_REQUIRED',
        error: 'Active admin session is required.',
      });
      return;
    }

    const result = await listOwnerAdminSessions({
      ownerUid,
      currentSessionId: current.sessionId,
    });

    res.json({
      ok: true,
      currentSessionId: current.sessionId,
      sessions: result.sessions,
      recentSecurityEvents: result.recentSecurityEvents,
    });
  });

  // Read-only status poll: validates active status without mutating lastActivityAt
  router.get('/autopilot/sessions/current', (_req, res) => {
    const current = res.locals.adminSession as AdminSessionRecord | undefined;
    if (!current) {
      res.status(401).json({
        ok: false,
        code: 'SESSION_REQUIRED',
        error: 'Active admin session is required.',
      });
      return;
    }

    res.json({
      ok: true,
      session: toPublicAdminSessionView(current, current.sessionId),
    });
  });

  // Explicit interactive activity heartbeat (never called during idle polling)
  router.post('/autopilot/sessions/activity', async (req, res) => {
    const current = res.locals.adminSession as AdminSessionRecord | undefined;
    if (!current) {
      res.status(401).json({
        ok: false,
        code: 'SESSION_REQUIRED',
        error: 'Active admin session is required.',
      });
      return;
    }

    const updated = await touchAdminSessionActivity({
      sessionId: current.sessionId,
      observedIp: resolveTrustedClientIp(req),
    });

    if (!updated) {
      res.status(401).json({
        ok: false,
        code: 'SESSION_REVOKED',
        error: 'This admin session is no longer active.',
      });
      return;
    }

    res.json({
      ok: true,
      session: toPublicAdminSessionView(updated, updated.sessionId),
    });
  });

  router.post('/autopilot/sessions/revoke-others', async (req, res) => {
    const ownerUid = String(res.locals.verifiedOwnerUid || '');
    const current = res.locals.adminSession as AdminSessionRecord | undefined;
    if (!current) {
      res.status(401).json({
        ok: false,
        code: 'SESSION_REQUIRED',
        error: 'Active admin session is required.',
      });
      return;
    }

    const { revokedCount } = await revokeAllOtherOwnerSessions({
      ownerUid,
      currentSessionId: current.sessionId,
      actorIp: resolveTrustedClientIp(req),
    });

    const listRes = await listOwnerAdminSessions({
      ownerUid,
      currentSessionId: current.sessionId,
    });

    res.json({
      ok: true,
      revokedCount,
      currentSessionId: current.sessionId,
      sessions: listRes.sessions,
      recentSecurityEvents: listRes.recentSecurityEvents,
    });
  });

  router.post('/autopilot/sessions/:id/revoke', async (req, res) => {
    const ownerUid = String(res.locals.verifiedOwnerUid || '');
    const current = res.locals.adminSession as AdminSessionRecord | undefined;
    if (!current) {
      res.status(401).json({
        ok: false,
        code: 'SESSION_REQUIRED',
        error: 'Active admin session is required.',
      });
      return;
    }

    const outcome = await revokeSingleAdminSession({
      ownerUid,
      targetSessionId: req.params.id,
      actorSessionId: current.sessionId,
      actorIp: resolveTrustedClientIp(req),
      reason: 'manual-remote',
      allowSelf: false,
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({
        ok: false,
        error: outcome.error,
      });
      return;
    }

    const listRes = await listOwnerAdminSessions({
      ownerUid,
      currentSessionId: current.sessionId,
    });

    res.json({
      ok: true,
      revokedSession: toPublicAdminSessionView(outcome.revokedSession, current.sessionId),
      currentSessionId: current.sessionId,
      sessions: listRes.sessions,
      recentSecurityEvents: listRes.recentSecurityEvents,
    });
  });

  router.post('/autopilot/sessions/logout', async (req, res) => {
    const ownerUid = String(res.locals.verifiedOwnerUid || '');
    const current = res.locals.adminSession as AdminSessionRecord | undefined;
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const reason =
      body.reason === 'inactivity-timeout' ? 'inactivity-timeout' : 'manual-logout';

    if (current) {
      await revokeSingleAdminSession({
        ownerUid,
        targetSessionId: current.sessionId,
        actorSessionId: current.sessionId,
        actorIp: resolveTrustedClientIp(req),
        reason,
        allowSelf: true,
      });
    }

    clearAdminSessionCookie(req, res);
    res.json({ ok: true });
  });

  return router;
}
