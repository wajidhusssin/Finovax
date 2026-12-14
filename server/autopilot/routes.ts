import express from 'express';
import { isGeminiConfigured } from './aiWriter.ts';
import { requireOwnerApiAuth } from './authGuard.ts';
import { fetchFeedFromSource, validateSafeExternalUrl } from './feedMonitor.ts';
import {
  computeUpdatedScheduleAfterSettingsChange,
  generateDraftForSpecificItem,
  isSchedulerRunning,
  publishAutopilotDraft,
  revalidateAndSaveDraftUpdate,
  runAutopilotCycle,
} from './scheduler.ts';
import {
  countPublishedInWindow,
  getPublishedAutopilotArticles,
  loadAutopilotStore,
  saveAutopilotStore,
} from './store.ts';
import {
  type AutopilotSource,
  CATEGORY_LABEL_TO_SLUG,
  type FinancialCategoryLabel,
  type PublishingMode,
  type SourceFeedType,
  VALID_FINANCIAL_CATEGORIES,
} from './types.ts';

export function createAutopilotRouter(): express.Router {
  const router = express.Router();

  // Public read-only endpoint returning ONLY published Autopilot articles (no drafts, logs, or secrets)
  router.get('/public/published', (_req, res) => {
    const published = getPublishedAutopilotArticles().map((d) => ({
      id: d.id,
      slug: d.slug,
      title: d.title,
      seoTitle: d.seoTitle,
      seoDescription: d.seoDescription,
      categorySlug: d.categorySlug,
      categoryLabel: d.categoryLabel,
      readTime: d.readTime,
      authorName: 'FinovaX Editorial Research Team',
      authorRole: 'Automated Research & Editorial Review Desk',
      excerpt: d.excerpt,
      bodyMarkdown: d.bodyMarkdown,
      keyTakeaways: d.keyTakeaways,
      faqs: d.faqs,
      sourceReferences: d.sourceReferences,
      publishedAt: d.publishedAt,
      updatedAt: d.updatedAt,
    }));
    res.json({ ok: true, articles: published });
  });

  // Protect all owner Autopilot routes
  router.use('/autopilot', requireOwnerApiAuth);

  router.get('/autopilot/overview', (_req, res) => {
    const store = loadAutopilotStore();
    const metrics = {
      sourcesMonitored: store.sources.filter((s) => s.enabled).length,
      totalSources: store.sources.length,
      newTopicsDiscovered: store.researchQueue.filter((q) => q.status === 'queued').length,
      articlesResearched: store.researchQueue.filter(
        (q) => q.status === 'drafted' || q.status === 'researching'
      ).length,
      draftsGenerated: store.drafts.length,
      awaitingApproval: store.drafts.filter((d) => d.status === 'Awaiting Approval').length,
      articlesPublished: store.drafts.filter((d) => d.status === 'Published').length,
      publishedToday: countPublishedInWindow(store.drafts, 24),
      publishedThisWeek: countPublishedInWindow(store.drafts, 24 * 7),
      failedJobs:
        store.researchQueue.filter((q) => q.status === 'failed').length +
        store.sources.filter((s) => s.enabled && s.lastStatus === 'error').length,
      lastAutomationRun: store.settings.lastRunAt,
      nextScheduledRun: store.settings.nextRunAt,
    };

    res.json({
      ok: true,
      aiConfigured: isGeminiConfigured(),
      schedulerRunning: isSchedulerRunning(),
      metrics,
      settings: store.settings,
      sources: store.sources,
      researchQueue: store.researchQueue,
      drafts: store.drafts,
      logs: store.logs,
    });
  });

  router.post('/autopilot/sync-known-articles', (req, res) => {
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
    saveAutopilotStore(store);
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
    saveAutopilotStore(store);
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

    saveAutopilotStore(store);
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
      saveAutopilotStore(store);
      res.json({ ok: true, source, itemCount: items.length, sampleHeadlines: items.slice(0, 3) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      source.lastCheckedAt = new Date().toISOString();
      source.lastStatus = 'error';
      source.lastError = msg;
      saveAutopilotStore(store);
      res.status(502).json({ ok: false, error: msg, source });
    }
  });

  router.delete('/autopilot/sources/:id', (req, res) => {
    const store = loadAutopilotStore();
    const before = store.sources.length;
    store.sources = store.sources.filter((s) => s.id !== req.params.id);
    if (store.sources.length === before) {
      res.status(404).json({ ok: false, error: 'Source not found.' });
      return;
    }
    saveAutopilotStore(store);
    res.json({ ok: true });
  });

  router.put('/autopilot/drafts/:id', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const categoryLabel = VALID_FINANCIAL_CATEGORIES.includes(
      body.categoryLabel as FinancialCategoryLabel
    )
      ? (body.categoryLabel as FinancialCategoryLabel)
      : undefined;

    const result = revalidateAndSaveDraftUpdate(req.params.id, {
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
      ...(body.status && ['Draft', 'Awaiting Approval', 'Approved', 'Rejected'].includes(body.status)
        ? { status: body.status }
        : {}),
    });

    if (!result.ok) {
      res.status(404).json(result);
      return;
    }
    res.json({ ok: true, draft: result.draft });
  });

  router.post('/autopilot/drafts/:id/publish', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const result = publishAutopilotDraft(req.params.id, Boolean(body.ownerOverride));
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json({ ok: true, draft: result.draft });
  });

  router.delete('/autopilot/drafts/:id', (req, res) => {
    const store = loadAutopilotStore();
    const before = store.drafts.length;
    store.drafts = store.drafts.filter((d) => d.id !== req.params.id);
    if (store.drafts.length === before) {
      res.status(404).json({ ok: false, error: 'Draft not found.' });
      return;
    }
    saveAutopilotStore(store);
    res.json({ ok: true });
  });

  router.put('/autopilot/settings', (req, res) => {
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
      store.settings.dailyPublishLimit = Math.max(1, Math.min(10, Math.round(body.dailyPublishLimit)));
    }
    if (typeof body.weeklyPublishLimit === 'number' && Number.isFinite(body.weeklyPublishLimit)) {
      store.settings.weeklyPublishLimit = Math.max(1, Math.min(35, Math.round(body.weeklyPublishLimit)));
    }
    if (typeof body.preferredPublishHourUtc === 'number' && Number.isFinite(body.preferredPublishHourUtc)) {
      store.settings.preferredPublishHourUtc = Math.max(0, Math.min(23, Math.round(body.preferredPublishHourUtc)));
    }
    if (typeof body.timezone === 'string' && body.timezone.trim()) {
      store.settings.timezone = body.timezone.trim().slice(0, 64);
    }
    if (typeof body.requireApprovalForHighRisk === 'boolean') {
      store.settings.requireApprovalForHighRisk = body.requireApprovalForHighRisk;
    }
    if (typeof body.autoInternalLinking === 'boolean') {
      store.settings.autoInternalLinking = body.autoInternalLinking;
    }
    if (typeof body.minQualityScore === 'number' && Number.isFinite(body.minQualityScore)) {
      store.settings.minQualityScore = Math.max(50, Math.min(95, Math.round(body.minQualityScore)));
    }
    if (typeof body.maxDraftsPerRun === 'number' && Number.isFinite(body.maxDraftsPerRun)) {
      store.settings.maxDraftsPerRun = Math.max(1, Math.min(5, Math.round(body.maxDraftsPerRun)));
    }

    computeUpdatedScheduleAfterSettingsChange(store);
    saveAutopilotStore(store);

    res.json({ ok: true, settings: store.settings });
  });

  return router;
}
