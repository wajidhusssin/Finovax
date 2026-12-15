import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Bot,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  FileCheck2,
  FileText,
  Globe,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Rss,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  AutopilotArticleDraft,
  AutopilotOverviewResponse,
  AutopilotSource,
  FinancialCategoryLabel,
  PublishingMode,
  SourceFeedType,
  createAutopilotSource,
  createManualArticleRequest,
  deleteAutopilotDraftRequest,
  deleteAutopilotSource,
  fetchAutopilotOverview,
  generateDraftForResearchItem,
  generateOfferArticleRequest,
  publishAutopilotDraftRequest,
  runAutopilotCycleRequest,
  syncKnownArticlesWithAutopilot,
  testAutopilotSource,
  updateAutopilotDraft,
  updateAutopilotSettings,
  updateAutopilotSource,
} from '../../services/autopilotService';
import { DatabaseOperationResult } from '../../services/database/collections';
import { DatabaseRuntimeStatus } from '../../services/database/databaseService';
import { PageSlug, ProductCategorySlug } from '../../types';
import { ManagedArticleItem, ManagedOffer } from '../../types/dashboard';
import {
  getRemainingPublicDays,
  isArticleFreshForPublicDisplay,
} from '../../utils/articleFreshness';

type AutopilotTab =
  | 'overview'
  | 'offer-builder'
  | 'manual-publisher'
  | 'sources'
  | 'research'
  | 'drafts'
  | 'calendar'
  | 'settings-logs';

const FINANCIAL_CATEGORIES: FinancialCategoryLabel[] = [
  'Personal Loans',
  'Credit Cards',
  'Business Loans',
  'Mortgages',
  'Auto Loans',
  'Insurance',
  'Credit Building',
  'Banking and Savings',
];

const SLUG_TO_CATEGORY_LABEL: Record<ProductCategorySlug, FinancialCategoryLabel> = {
  'personal-loans': 'Personal Loans',
  'credit-cards': 'Credit Cards',
  'business-loans': 'Business Loans',
  mortgages: 'Mortgages',
  'auto-loans': 'Auto Loans',
  insurance: 'Insurance',
  'credit-building': 'Credit Building',
  'banking-savings': 'Banking and Savings',
};

interface AIArticleAutopilotSectionProps {
  existingWorkspaceDrafts: ManagedArticleItem[];
  offers?: ManagedOffer[];
  preselectedOfferForBuilder?: ManagedOffer | null;
  onClearPreselectedOffer?: () => void;
  dbStatus: DatabaseRuntimeStatus;
  onSyncDraftToBlogManager: (
    draft: AutopilotArticleDraft,
    publishImmediately: boolean
  ) => Promise<DatabaseOperationResult<ManagedArticleItem>>;
  onNavigatePublic: (page: PageSlug) => void;
  onSelectBlogManager: () => void;
}

function formatDateTimeShort(iso: string | null): string {
  if (!iso) return 'Not yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AIArticleAutopilotSection({
  existingWorkspaceDrafts,
  offers = [],
  preselectedOfferForBuilder = null,
  onClearPreselectedOffer,
  dbStatus,
  onSyncDraftToBlogManager,
  onNavigatePublic,
  onSelectBlogManager,
}: AIArticleAutopilotSectionProps) {
  const [activeTab, setActiveTab] = useState<AutopilotTab>('overview');
  const [overview, setOverview] = useState<AutopilotOverviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [isRunningCycle, setIsRunningCycle] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  // Add Source Form State
  const [showAddSource, setShowAddSource] = useState(false);
  const [newSourceName, setNewSourceName] = useState('');
  const [newSourceOrg, setNewSourceOrg] = useState('');
  const [newSourceUrl, setNewSourceUrl] = useState('');
  const [newSourceType, setNewSourceType] = useState<SourceFeedType>('rss');
  const [newSourceCategory, setNewSourceCategory] =
    useState<FinancialCategoryLabel>('Personal Loans');
  const [isSavingSource, setIsSavingSource] = useState(false);

  // Affiliate Offer Article Builder State
  const [offerLinkedId, setOfferLinkedId] = useState<string>('');
  const [offerProviderName, setOfferProviderName] = useState('');
  const [offerProductName, setOfferProductName] = useState('');
  const [offerCategory, setOfferCategory] = useState<FinancialCategoryLabel>('Personal Loans');
  const [offerCompanyUrl, setOfferCompanyUrl] = useState('');
  const [offerLandingUrl, setOfferLandingUrl] = useState('');
  const [offerTrackingUrl, setOfferTrackingUrl] = useState('');
  const [offerExpiresAt, setOfferExpiresAt] = useState('');
  const [offerAudienceHint, setOfferAudienceHint] = useState('');
  const [offerNotes, setOfferNotes] = useState('');
  const [isBuildingOfferArticle, setIsBuildingOfferArticle] = useState(false);

  // Manual Article Publisher State
  const [manualTitle, setManualTitle] = useState('');
  const [manualSlug, setManualSlug] = useState('');
  const [manualCategory, setManualCategory] = useState<FinancialCategoryLabel>('Personal Loans');
  const [manualExcerpt, setManualExcerpt] = useState('');
  const [manualBody, setManualBody] = useState('');
  const [manualRefUrl, setManualRefUrl] = useState('');
  const [manualRefPublisher, setManualRefPublisher] = useState('');
  const [isSavingManualArticle, setIsSavingManualArticle] = useState(false);

  // Private Archived Preview Modal (for >10-day expired articles)
  const [previewExpiredArticle, setPreviewExpiredArticle] = useState<AutopilotArticleDraft | null>(
    null
  );

  // Edit Draft Modal State
  const [editingDraft, setEditingDraft] = useState<AutopilotArticleDraft | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSeoTitle, setEditSeoTitle] = useState('');
  const [editSeoDesc, setEditSeoDesc] = useState('');
  const [editCategory, setEditCategory] = useState<FinancialCategoryLabel>('Personal Loans');
  const [editExcerpt, setEditExcerpt] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editScheduledFor, setEditScheduledFor] = useState('');
  const [editOfferExpiresAt, setEditOfferExpiresAt] = useState('');
  const [editOfferCtaLabel, setEditOfferCtaLabel] = useState('');
  const [isSavingDraft, setIsSavingDraft] = useState(false);

  // Inspect Quality Gate Modal
  const [inspectingDraft, setInspectingDraft] = useState<AutopilotArticleDraft | null>(null);

  // Local settings form state
  const [settingsSaving, setSettingsSaving] = useState(false);

  const loadData = useCallback(async () => {
    setErrorMsg(null);
    try {
      const data = await fetchAutopilotOverview();
      setOverview(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load AI Article Autopilot.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Pre-fill Affiliate Offer Article Builder when launched from Manage Offers
  useEffect(() => {
    if (!preselectedOfferForBuilder) return;
    setOfferLinkedId(preselectedOfferForBuilder.id);
    setOfferProviderName(preselectedOfferForBuilder.providerName);
    setOfferProductName(preselectedOfferForBuilder.productName);
    setOfferCategory(
      SLUG_TO_CATEGORY_LABEL[preselectedOfferForBuilder.categorySlug] || 'Personal Loans'
    );
    setOfferTrackingUrl(preselectedOfferForBuilder.affiliateUrl || '');
    setOfferNotes(preselectedOfferForBuilder.notes || '');
    setActiveTab('offer-builder');
    onClearPreselectedOffer?.();
  }, [preselectedOfferForBuilder, onClearPreselectedOffer]);

  // Keep backend duplicate detector synced with all Blog Manager + Firestore titles
  useEffect(() => {
    const known = existingWorkspaceDrafts.map((d) => ({
      title: d.title,
      slug: d.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, ''),
    }));
    if (known.length > 0) {
      void syncKnownArticlesWithAutopilot(known).catch(() => {});
    }
  }, [existingWorkspaceDrafts]);

  const handleRunCycle = async (discoverOnly: boolean) => {
    setIsRunningCycle(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const res = await runAutopilotCycleRequest({ discoverOnly });
      await loadData();
      if (!res.ok || res.log.status === 'failed') {
        setErrorMsg(res.log.errors[0] || res.log.message);
      } else if (res.log.errors.length > 0) {
        setStatusNotice(`${res.log.message} (${res.log.errors[0]})`);
      } else {
        setStatusNotice(res.log.message);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Automation run failed.');
    } finally {
      setIsRunningCycle(false);
    }
  };

  const handleToggleAutomation = async () => {
    if (!overview) return;
    setSettingsSaving(true);
    setErrorMsg(null);
    try {
      await updateAutopilotSettings({
        automationEnabled: !overview.settings.automationEnabled,
      });
      await loadData();
      setStatusNotice(
        !overview.settings.automationEnabled
          ? 'Background Autopilot scheduler resumed.'
          : 'Background Autopilot scheduler paused.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to toggle scheduler.');
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleGenerateFromResearch = async (itemId: string) => {
    setBusyItemId(itemId);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const res = await generateDraftForResearchItem(itemId);
      // Sync generated draft into Firestore / Blog Manager as Draft
      const syncRes = await onSyncDraftToBlogManager(res.draft, res.draft.status === 'Published');
      if (syncRes.ok && syncRes.data) {
        await updateAutopilotDraft(res.draft.id, {
          firestoreArticleId: syncRes.data.id,
          firestoreSyncedAt: new Date().toISOString(),
        });
      }
      await loadData();
      setStatusNotice(
        `Draft "${res.draft.title}" created (${res.draft.qualityCheck.overallScore}/100 quality · Status: ${res.draft.status}).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI article generation failed.');
      await loadData();
    } finally {
      setBusyItemId(null);
    }
  };

  const handleAddSource = async (e: FormEvent) => {
    e.preventDefault();
    setIsSavingSource(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      await createAutopilotSource({
        name: newSourceName,
        organization: newSourceOrg,
        url: newSourceUrl,
        type: newSourceType,
        defaultCategory: newSourceCategory,
        enabled: true,
        respectRobotsTxt: true,
      });
      setNewSourceName('');
      setNewSourceOrg('');
      setNewSourceUrl('');
      setShowAddSource(false);
      await loadData();
      setStatusNotice('Added new financial source feed.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add source.');
    } finally {
      setIsSavingSource(false);
    }
  };

  const handleToggleSource = async (source: AutopilotSource) => {
    setBusyItemId(source.id);
    setErrorMsg(null);
    try {
      await updateAutopilotSource(source.id, { enabled: !source.enabled });
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update source.');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleTestSource = async (source: AutopilotSource) => {
    setBusyItemId(source.id);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const res = await testAutopilotSource(source.id);
      await loadData();
      setStatusNotice(
        `Source "${source.name}" verified: ${res.itemCount} live item(s) retrieved.`
      );
    } catch (err) {
      await loadData();
      setErrorMsg(err instanceof Error ? err.message : 'Feed test failed.');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleDeleteSource = async (source: AutopilotSource) => {
    setBusyItemId(source.id);
    setErrorMsg(null);
    try {
      await deleteAutopilotSource(source.id);
      await loadData();
      setStatusNotice(`Removed source "${source.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to remove source.');
    } finally {
      setBusyItemId(null);
    }
  };

  const applyCatalogOfferSelection = (offerId: string) => {
    setOfferLinkedId(offerId);
    const chosen = offers.find((o) => o.id === offerId);
    if (!chosen) return;
    setOfferProviderName(chosen.providerName);
    setOfferProductName(chosen.productName);
    setOfferCategory(SLUG_TO_CATEGORY_LABEL[chosen.categorySlug] || 'Personal Loans');
    setOfferTrackingUrl(chosen.affiliateUrl || '');
    setOfferNotes(chosen.notes || '');
  };

  const handleBuildOfferArticle = async (e: FormEvent) => {
    e.preventDefault();
    setIsBuildingOfferArticle(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const res = await generateOfferArticleRequest({
        linkedOfferId: offerLinkedId || null,
        providerName: offerProviderName,
        productName: offerProductName,
        categoryLabel: offerCategory,
        companyUrl: offerCompanyUrl,
        offerLandingUrl: offerLandingUrl,
        affiliateTrackingUrl: offerTrackingUrl,
        offerExpiresAt: offerExpiresAt || null,
        targetAudienceHint: offerAudienceHint,
        notes: offerNotes,
      });

      const syncRes = await onSyncDraftToBlogManager(res.draft, false);
      if (syncRes.ok && syncRes.data) {
        await updateAutopilotDraft(res.draft.id, {
          firestoreArticleId: syncRes.data.id,
          firestoreSyncedAt: new Date().toISOString(),
        });
      }

      await loadData();
      setActiveTab('drafts');
      setStatusNotice(
        `Affiliate Offer Guide "${res.draft.title}" generated (${res.draft.qualityCheck.overallScore}/100) and held in Awaiting Approval for your review.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to generate Affiliate Offer SEO article.'
      );
    } finally {
      setIsBuildingOfferArticle(false);
    }
  };

  const handleSubmitManualArticle = async (publishNow: boolean) => {
    setIsSavingManualArticle(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const sourceReferences =
        manualRefUrl.trim().startsWith('https://')
          ? [
              {
                title: `${manualRefPublisher.trim() || 'Official Source Reference'}`,
                publisher: manualRefPublisher.trim() || 'Official Source',
                url: manualRefUrl.trim(),
                publishedAt: new Date().toISOString().slice(0, 10),
              },
            ]
          : [];

      const res = await createManualArticleRequest({
        title: manualTitle,
        slug: manualSlug.trim() || undefined,
        categoryLabel: manualCategory,
        excerpt: manualExcerpt,
        bodyMarkdown: manualBody,
        sourceReferences,
        publishNow,
      });

      const syncRes = await onSyncDraftToBlogManager(res.draft, publishNow);
      if (syncRes.ok && syncRes.data) {
        await updateAutopilotDraft(res.draft.id, {
          firestoreArticleId: syncRes.data.id,
          firestoreSyncedAt: new Date().toISOString(),
        });
      }

      setManualTitle('');
      setManualSlug('');
      setManualExcerpt('');
      setManualBody('');
      setManualRefUrl('');
      setManualRefPublisher('');
      await loadData();
      setActiveTab(publishNow ? 'calendar' : 'drafts');
      setStatusNotice(
        publishNow
          ? `Published manual article "${res.draft.title}" live for 10 days (exempt from AI weekly quota).`
          : `Saved manual article draft "${res.draft.title}" for editing or later publishing.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save manual article.');
    } finally {
      setIsSavingManualArticle(false);
    }
  };

  const openEditModal = (draft: AutopilotArticleDraft) => {
    setEditingDraft(draft);
    setEditTitle(draft.title);
    setEditSeoTitle(draft.seoTitle);
    setEditSeoDesc(draft.seoDescription);
    setEditCategory(draft.categoryLabel);
    setEditExcerpt(draft.excerpt);
    setEditBody(draft.bodyMarkdown);
    setEditScheduledFor(draft.scheduledFor ? draft.scheduledFor.slice(0, 10) : '');
    setEditOfferExpiresAt(draft.offerMeta?.offerExpiresAt ? draft.offerMeta.offerExpiresAt.slice(0, 10) : '');
    setEditOfferCtaLabel(draft.offerMeta?.ctaLabel || '');
  };

  const handleSaveDraftEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingDraft) return;
    setIsSavingDraft(true);
    setErrorMsg(null);
    try {
      const nextOfferMeta = editingDraft.offerMeta
        ? {
            ...editingDraft.offerMeta,
            ctaLabel: editOfferCtaLabel.trim() || editingDraft.offerMeta.ctaLabel,
            offerExpiresAt: editOfferExpiresAt
              ? new Date(`${editOfferExpiresAt}T23:59:59.000Z`).toISOString()
              : null,
          }
        : undefined;

      const res = await updateAutopilotDraft(editingDraft.id, {
        title: editTitle,
        seoTitle: editSeoTitle,
        seoDescription: editSeoDesc,
        categoryLabel: editCategory,
        excerpt: editExcerpt,
        bodyMarkdown: editBody,
        scheduledFor: editScheduledFor || null,
        ...(nextOfferMeta ? { offerMeta: nextOfferMeta } : {}),
      });
      await onSyncDraftToBlogManager(res.draft, res.draft.status === 'Published');
      setEditingDraft(null);
      await loadData();
      setStatusNotice(`Saved edits to "${res.draft.title}" and re-ran Quality Gate.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save draft edits.');
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handlePublishDraft = async (draft: AutopilotArticleDraft, ownerOverride = false) => {
    setBusyItemId(draft.id);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const res = await publishAutopilotDraftRequest(draft.id, ownerOverride);
      const syncRes = await onSyncDraftToBlogManager(res.draft, true);
      if (syncRes.ok && syncRes.data) {
        await updateAutopilotDraft(res.draft.id, {
          firestoreArticleId: syncRes.data.id,
          firestoreSyncedAt: new Date().toISOString(),
        });
      }
      await loadData();
      setStatusNotice(
        `Published "${res.draft.title}" to FinovaX Blog (/blog/${res.draft.slug}) and synced to ${
          dbStatus.canPersistToCloud ? 'Firestore articles' : 'local Blog Manager'
        }.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to publish draft.');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleSyncDraftOnly = async (draft: AutopilotArticleDraft) => {
    setBusyItemId(draft.id);
    setErrorMsg(null);
    try {
      const syncRes = await onSyncDraftToBlogManager(draft, draft.status === 'Published');
      if (!syncRes.ok || !syncRes.data) {
        setErrorMsg(syncRes.error || 'Failed to sync draft to Blog Manager.');
        return;
      }
      await updateAutopilotDraft(draft.id, {
        firestoreArticleId: syncRes.data.id,
        firestoreSyncedAt: new Date().toISOString(),
      });
      await loadData();
      setStatusNotice(
        `Synced "${draft.title}" to ${
          dbStatus.canPersistToCloud ? 'Firestore articles collection' : 'local Blog Manager'
        }.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleDeleteDraft = async (draft: AutopilotArticleDraft) => {
    setBusyItemId(draft.id);
    setErrorMsg(null);
    try {
      await deleteAutopilotDraftRequest(draft.id);
      await loadData();
      setStatusNotice(`Deleted Autopilot draft "${draft.title}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete draft.');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleSettingsPatch = async (patch: Record<string, unknown>, message: string) => {
    setSettingsSaving(true);
    setErrorMsg(null);
    try {
      await updateAutopilotSettings(patch);
      await loadData();
      setStatusNotice(message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update settings.');
    } finally {
      setSettingsSaving(false);
    }
  };

  const publishedDrafts = useMemo(
    () => (overview?.drafts || []).filter((d) => d.status === 'Published'),
    [overview]
  );

  const scheduledOrPendingDrafts = useMemo(
    () => (overview?.drafts || []).filter((d) => d.status !== 'Published'),
    [overview]
  );

  if (isLoading && !overview) {
    return (
      <div className="fintech-card p-8 text-center text-sm text-[#94A3B8]">
        Loading AI Article Autopilot workspace...
      </div>
    );
  }

  return (
    <div className="space-y-6 text-[#F8FAFC]">
      {/* Top Status & Control Strip */}
      <div className="fintech-card p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#10B981]">
              <Bot className="w-4 h-4" aria-hidden="true" />
              <span>AI Article Autopilot</span>
            </span>
            <span className="text-[#94A3B8]">·</span>
            <span
              className={`text-xs font-semibold px-2.5 py-0.5 rounded-md border ${
                overview?.aiConfigured
                  ? 'border-[#10B981]/40 bg-[#10B981]/15 text-[#10B981]'
                  : 'border-amber-500/40 bg-amber-950/40 text-amber-300'
              }`}
            >
              {overview?.aiConfigured ? 'Gemini AI Writer Ready' : 'GEMINI_API_KEY Missing'}
            </span>
            <span className="text-[#94A3B8]">·</span>
            <span className="text-xs font-semibold text-slate-300">
              Mode: <span className="text-white">{overview?.settings.mode || 'Approval'}</span>
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#94A3B8]">
            {overview?.settings.lastRunMessage ||
              'Monitors official U.S. regulatory RSS feeds & APIs, verifies facts, screens for YMYL compliance, and prepares SEO articles.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isRunningCycle}
            onClick={() => void handleRunCycle(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#263449] bg-[#1C293B] hover:border-[#10B981] text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
          >
            <Rss className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
            <span>{isRunningCycle ? 'Scanning...' : 'Scan US Feeds'}</span>
          </button>

          <button
            type="button"
            disabled={isRunningCycle}
            onClick={() => void handleRunCycle(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer shadow-xs"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isRunningCycle ? 'Running Pipeline...' : 'Run AI Autopilot Now'}</span>
          </button>

          <button
            type="button"
            disabled={settingsSaving}
            onClick={() => void handleToggleAutomation()}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
              overview?.settings.automationEnabled
                ? 'border-amber-500/40 bg-amber-950/30 text-amber-200 hover:bg-amber-950/50'
                : 'border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981] hover:bg-[#10B981]/20'
            }`}
          >
            {overview?.settings.automationEnabled ? (
              <>
                <PauseCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Pause Schedule</span>
              </>
            ) : (
              <>
                <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Enable Schedule</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Notices & Errors */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 flex items-start justify-between gap-3 text-xs sm:text-sm text-rose-200"
        >
          <span className="inline-flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            aria-label="Dismiss error"
            className="text-rose-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {statusNotice && (
        <div
          role="status"
          className="rounded-xl border border-[#10B981]/40 bg-[#10B981]/15 px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-white"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" aria-hidden="true" />
            <span>{statusNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            aria-label="Dismiss notice"
            className="text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div
        role="tablist"
        aria-label="AI Article Autopilot Modules"
        className="flex flex-wrap gap-2 border-b border-[#263449] pb-3"
      >
        {(
          [
            { id: 'overview', label: 'Automation Dashboard', icon: Activity },
            {
              id: 'offer-builder',
              label: 'Affiliate Offer Builder',
              icon: Sparkles,
            },
            {
              id: 'manual-publisher',
              label: 'Manual Publisher',
              icon: Edit3,
            },
            {
              id: 'sources',
              label: `Sources (${overview?.metrics.sourcesMonitored ?? 0}/${overview?.metrics.totalSources ?? 0})`,
              icon: Globe,
            },
            {
              id: 'research',
              label: `Research Queue (${overview?.metrics.newTopicsDiscovered ?? 0})`,
              icon: Rss,
            },
            {
              id: 'drafts',
              label: `Drafts & Quality Gate (${overview?.metrics.draftsGenerated ?? 0})`,
              icon: FileCheck2,
            },
            {
              id: 'calendar',
              label: `Calendar & History (${overview?.metrics.articlesPublished ?? 0})`,
              icon: Calendar,
            },
            {
              id: 'settings-logs',
              label: `Settings & Logs (${overview?.logs.length ?? 0})`,
              icon: Settings,
            },
          ] as { id: AutopilotTab; label: string; icon: typeof Activity }[]
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#10B981] text-white'
                  : 'bg-[#151F30] border border-[#263449] text-[#94A3B8] hover:text-white hover:border-[#10B981]/50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {[
              {
                label: 'Weekly AI Quota',
                value: `${overview.weeklyAiQuota?.aiPublishedCount ?? overview.metrics.publishedThisWeek} / ${overview.weeklyAiQuota?.limit ?? 3}`,
                sub: `${overview.weeklyAiQuota?.isoWeekKey || 'Current week'} · Mon/Wed/Fri 9 AM ET`,
                icon: ShieldCheck,
              },
              {
                label: '10-Day Public Window',
                value: `${overview.metrics.freshPublicCount ?? publishedDrafts.length} Live`,
                sub: `${overview.metrics.expiredHiddenCount ?? 0} expired article(s) preserved privately`,
                icon: Clock,
              },
              {
                label: 'Drafts & Approval Queue',
                value: `${overview.metrics.draftsGenerated}`,
                sub: `${overview.metrics.awaitingApproval} awaiting owner approval (Min 85/100)`,
                icon: FileText,
              },
              {
                label: 'Next M/W/F 9 AM ET Slot',
                value: overview.settings.automationEnabled
                  ? formatDateTimeShort(
                      overview.nextScheduledSlot?.scheduledAtIso || overview.metrics.nextScheduledRun
                    )
                  : 'Paused',
                sub: `${overview.metrics.sourcesMonitored}/${overview.metrics.totalSources} official sources active`,
                icon: Calendar,
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div key={card.label} className="fintech-card p-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#94A3B8]">{card.label}</span>
                    <Icon className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                  </div>
                  <p className="font-display text-2xl font-extrabold text-white tabular-nums">
                    {card.value}
                  </p>
                  <p className="text-[11px] text-[#94A3B8]">{card.sub}</p>
                </div>
              );
            })}
          </div>

          {overview.categoryCoverage && overview.categoryCoverage.length > 0 && (
            <div className="fintech-card p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-white">
                    8-Category Rotation Coverage (Latest 10 Days)
                  </h2>
                  <p className="text-xs text-[#94A3B8]">
                    Scheduled runs prioritize categories with zero fresh public articles so all 8 financial categories receive balanced coverage.
                  </p>
                </div>
                <span className="text-xs font-semibold text-[#10B981]">
                  Text-Only Editorial Pipeline
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {overview.categoryCoverage.map((cat) => (
                  <div
                    key={cat.categorySlug}
                    className="rounded-xl border border-[#263449] bg-[#1C293B] p-3.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white truncate">
                        {cat.categoryLabel}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          cat.freshPublicCount > 0
                            ? 'bg-[#10B981]/20 text-[#10B981]'
                            : 'bg-[#151F30] text-[#94A3B8]'
                        }`}
                      >
                        {cat.freshPublicCount} Fresh
                      </span>
                    </div>
                    <p className="text-[11px] text-[#94A3B8]">
                      Total stored: {cat.totalArticles ?? cat.publishedCount ?? 0} · Last:{' '}
                      {cat.lastPublishedAt ? cat.lastPublishedAt.slice(0, 10) : 'None yet'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="fintech-card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-white">
                  Approval Queue Preview
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('drafts')}
                  className="text-xs font-semibold text-[#10B981] hover:underline cursor-pointer"
                >
                  Open Drafts &amp; Quality Gate
                </button>
              </div>
              {scheduledOrPendingDrafts.length === 0 ? (
                <p className="text-sm text-[#94A3B8]">
                  No pending Autopilot drafts yet. Click &ldquo;Scan US Feeds&rdquo; or &ldquo;Run AI Autopilot Now&rdquo; above to research new topics.
                </p>
              ) : (
                <div className="space-y-3">
                  {scheduledOrPendingDrafts.slice(0, 4).map((draft) => (
                    <div
                      key={draft.id}
                      className="rounded-xl border border-[#263449] bg-[#1C293B] p-4 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 text-[11px] text-[#94A3B8]">
                          <span className="font-semibold text-[#10B981]">{draft.categoryLabel}</span>
                          <span>·</span>
                          <span>Score {draft.qualityCheck.overallScore}/100</span>
                          <span>·</span>
                          <span className="text-amber-300">{draft.status}</span>
                        </div>
                        <p className="text-sm font-semibold text-white truncate">{draft.title}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('drafts')}
                        className="px-3 py-1.5 rounded-lg bg-[#151F30] border border-[#263449] hover:border-[#10B981] text-xs font-semibold text-white shrink-0 cursor-pointer"
                      >
                        Review
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="fintech-card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-white">
                  Recent Execution Activity
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('settings-logs')}
                  className="text-xs font-semibold text-[#10B981] hover:underline cursor-pointer"
                >
                  View All Logs
                </button>
              </div>
              {overview.logs.length === 0 ? (
                <p className="text-sm text-[#94A3B8]">
                  No automation cycles recorded yet. Trigger a manual scan to verify your configured U.S. regulatory feeds.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {overview.logs.slice(0, 5).map((log) => (
                    <div
                      key={log.id}
                      className="rounded-xl border border-[#263449] bg-[#1C293B] px-4 py-3 space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white capitalize">
                          {log.trigger} run · {log.status}
                        </span>
                        <span className="text-[#94A3B8]">{formatDateTimeShort(log.finishedAt)}</span>
                      </div>
                      <p className="text-[#94A3B8]">{log.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: AFFILIATE OFFER ARTICLE BUILDER */}
      {activeTab === 'offer-builder' && (
        <div className="space-y-6">
          <div className="fintech-card p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#263449] pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  Affiliate Offer Article Builder
                </h2>
                <p className="text-xs text-[#94A3B8] mt-1">
                  Enter a partner company URL, offer landing page, and affiliate tracking link. AI researches the product safely, builds an original U.S. educational SEO guide (85+ quality score), attaches an FTC Affiliate Disclosure &amp; honest CTA, and holds it in Awaiting Approval for your review.
                </p>
              </div>
              <span className="text-xs font-semibold px-3 py-1 rounded-lg bg-[#10B981]/15 text-[#10B981] shrink-0">
                Mandatory Owner Review Before Publish
              </span>
            </div>

            {offers.length > 0 && (
              <div className="rounded-xl border border-[#263449] bg-[#1C293B] p-4 space-y-2">
                <label className="block text-xs font-semibold text-slate-200">
                  Quick-Fill from Existing Affiliate Offer Catalog (Optional)
                </label>
                <select
                  value={offerLinkedId}
                  onChange={(e) => applyCatalogOfferSelection(e.target.value)}
                  className="w-full sm:max-w-md px-3 py-2 rounded-lg text-sm"
                >
                  <option value="">-- Enter Offer Details Manually --</option>
                  {offers.map((offer) => (
                    <option key={offer.id} value={offer.id}>
                      {offer.providerName} — {offer.productName} ({offer.status})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <form onSubmit={handleBuildOfferArticle} className="space-y-4 text-xs sm:text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Company / Lender Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={offerProviderName}
                    onChange={(e) => setOfferProviderName(e.target.value)}
                    placeholder="e.g., SoFi or Marcus by Goldman Sachs"
                    className="w-full px-3 py-2 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Offer / Loan Product Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={offerProductName}
                    onChange={(e) => setOfferProductName(e.target.value)}
                    placeholder="e.g., Fixed-Rate Personal Consolidation Loan"
                    className="w-full px-3 py-2 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    FinovaX Category *
                  </label>
                  <select
                    value={offerCategory}
                    onChange={(e) => setOfferCategory(e.target.value as FinancialCategoryLabel)}
                    className="w-full px-3 py-2 rounded-lg"
                  >
                    {FINANCIAL_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Official Company Website URL (HTTPS) *
                  </label>
                  <input
                    type="url"
                    required
                    value={offerCompanyUrl}
                    onChange={(e) => setOfferCompanyUrl(e.target.value)}
                    placeholder="https://www.examplelender.com"
                    className="w-full px-3 py-2 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Offer Landing Page URL (HTTPS) *
                  </label>
                  <input
                    type="url"
                    required
                    value={offerLandingUrl}
                    onChange={(e) => setOfferLandingUrl(e.target.value)}
                    placeholder="https://www.examplelender.com/personal-loans"
                    className="w-full px-3 py-2 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Your Affiliate Tracking Link (HTTPS) *
                  </label>
                  <input
                    type="url"
                    required
                    value={offerTrackingUrl}
                    onChange={(e) => setOfferTrackingUrl(e.target.value)}
                    placeholder="https://partner.example.com/track?id=..."
                    className="w-full px-3 py-2 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Offer Expiry Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={offerExpiresAt}
                    onChange={(e) => setOfferExpiresAt(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Intended Audience Hint (Optional)
                  </label>
                  <input
                    type="text"
                    value={offerAudienceHint}
                    onChange={(e) => setOfferAudienceHint(e.target.value)}
                    placeholder="e.g., US borrowers with 680+ credit consolidating high-APR card debt"
                    className="w-full px-3 py-2 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1">
                  Owner Research Notes / Key Points to Cover (Optional)
                </label>
                <textarea
                  rows={2}
                  value={offerNotes}
                  onChange={(e) => setOfferNotes(e.target.value)}
                  placeholder="Optional verified details to highlight (e.g., no prepayment penalty, soft-pull rate check)..."
                  className="w-full px-3 py-2 rounded-lg"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#263449]">
                <p className="text-xs text-[#94A3B8]">
                  Published offer articles count toward the 3/week AI limit, expire publicly after 10 days, and automatically suppress CTA tracking links if paused or expired.
                </p>
                <button
                  type="submit"
                  disabled={isBuildingOfferArticle}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold cursor-pointer shadow-xs"
                >
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isBuildingOfferArticle
                      ? 'Researching & Building Article...'
                      : 'Research Offer & Build SEO Article'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB: INDEPENDENT MANUAL ARTICLE PUBLISHER */}
      {activeTab === 'manual-publisher' && (
        <div className="space-y-6">
          <div className="fintech-card p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#263449] pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  Manual Article Publisher
                </h2>
                <p className="text-xs text-[#94A3B8] mt-1">
                  Publish your own Owner-written educational guides independently of the 3-articles/week AI limit. Published manual articles appear immediately on FinovaX and obey the strict 10-day public display window.
                </p>
              </div>
              <span className="text-xs font-semibold px-3 py-1 rounded-lg bg-[#10B981]/15 text-[#10B981] shrink-0">
                Unlimited · Exempt from AI Weekly Quota
              </span>
            </div>

            <div className="space-y-4 text-xs sm:text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Article Title *
                  </label>
                  <input
                    type="text"
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    placeholder="e.g., How U.S. Borrowers Should Evaluate Origination Fees in 2026"
                    className="w-full px-3 py-2 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Financial Category *
                  </label>
                  <select
                    value={manualCategory}
                    onChange={(e) => setManualCategory(e.target.value as FinancialCategoryLabel)}
                    className="w-full px-3 py-2 rounded-lg"
                  >
                    {FINANCIAL_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Custom URL Slug (Optional)
                  </label>
                  <input
                    type="text"
                    value={manualSlug}
                    onChange={(e) => setManualSlug(e.target.value)}
                    placeholder="auto-generated-from-title"
                    className="w-full px-3 py-2 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Official Reference Publisher (Optional)
                  </label>
                  <input
                    type="text"
                    value={manualRefPublisher}
                    onChange={(e) => setManualRefPublisher(e.target.value)}
                    placeholder="e.g., Consumer Financial Protection Bureau"
                    className="w-full px-3 py-2 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Official Reference HTTPS URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={manualRefUrl}
                    onChange={(e) => setManualRefUrl(e.target.value)}
                    placeholder="https://www.consumerfinance.gov/..."
                    className="w-full px-3 py-2 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1">
                  Excerpt / Meta Summary * (20–1,200 chars)
                </label>
                <textarea
                  rows={2}
                  value={manualExcerpt}
                  onChange={(e) => setManualExcerpt(e.target.value)}
                  placeholder="Concise educational summary displayed on FinovaX cards and search snippets..."
                  className="w-full px-3 py-2 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1">
                  Full Article Body (Markdown) *
                </label>
                <textarea
                  rows={12}
                  value={manualBody}
                  onChange={(e) => setManualBody(e.target.value)}
                  placeholder="## Key Overview&#10;&#10;Write your educational article in Markdown with clear ## H2 headings, bullet lists, and an educational disclaimer..."
                  className="w-full px-3 py-2 rounded-lg font-mono text-xs leading-relaxed"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-[#263449]">
                <button
                  type="button"
                  disabled={isSavingManualArticle}
                  onClick={() => void handleSubmitManualArticle(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#263449] bg-[#1C293B] hover:border-[#10B981] text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isSavingManualArticle ? 'Saving...' : 'Save as Draft'}
                </button>
                <button
                  type="button"
                  disabled={isSavingManualArticle}
                  onClick={() => void handleSubmitManualArticle(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold cursor-pointer shadow-xs"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isSavingManualArticle ? 'Publishing...' : 'Publish Live Now (10-Day Window)'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SOURCES MONITOR */}
      {activeTab === 'sources' && overview && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                U.S. Financial RSS Feeds &amp; Approved Government APIs
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Respects robots.txt rules, reads public RSS/Atom/JSON summaries only, and never copies full third-party articles.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddSource((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-semibold cursor-pointer self-start"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Add Custom Source</span>
            </button>
          </div>

          {showAddSource && (
            <form onSubmit={handleAddSource} className="fintech-card p-5 space-y-4">
              <h3 className="font-display text-sm font-bold text-white">
                Add Configurable HTTPS RSS / Atom / JSON Feed
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Source Name
                  </label>
                  <input
                    type="text"
                    required
                    value={newSourceName}
                    onChange={(e) => setNewSourceName(e.target.value)}
                    placeholder="e.g., IRS Consumer Tax News"
                    className="w-full px-3 py-2 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Organization / Publisher
                  </label>
                  <input
                    type="text"
                    required
                    value={newSourceOrg}
                    onChange={(e) => setNewSourceOrg(e.target.value)}
                    placeholder="e.g., Internal Revenue Service"
                    className="w-full px-3 py-2 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Default Category
                  </label>
                  <select
                    value={newSourceCategory}
                    onChange={(e) => setNewSourceCategory(e.target.value as FinancialCategoryLabel)}
                    className="w-full px-3 py-2 rounded-lg text-sm"
                  >
                    {FINANCIAL_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    HTTPS Feed or API URL
                  </label>
                  <input
                    type="url"
                    required
                    value={newSourceUrl}
                    onChange={(e) => setNewSourceUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Feed Format
                  </label>
                  <select
                    value={newSourceType}
                    onChange={(e) => setNewSourceType(e.target.value as SourceFeedType)}
                    className="w-full px-3 py-2 rounded-lg text-sm"
                  >
                    <option value="rss">RSS 2.0 XML</option>
                    <option value="atom">Atom XML</option>
                    <option value="federal-register-json">Federal Register JSON API</option>
                  </select>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddSource(false)}
                  className="px-4 py-2 rounded-lg border border-[#263449] text-xs font-semibold text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingSource}
                  className="px-4 py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isSavingSource ? 'Validating & Saving...' : 'Save Source'}
                </button>
              </div>
            </form>
          )}

          <div className="fintech-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#263449] bg-[#0A101C] text-[11px] uppercase tracking-wider text-[#94A3B8]">
                    <th className="py-3 px-5">Source / Agency</th>
                    <th className="py-3 px-4">Default Category</th>
                    <th className="py-3 px-4">Format</th>
                    <th className="py-3 px-4">Last Status</th>
                    <th className="py-3 px-4">State</th>
                    <th className="py-3 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#263449]">
                  {overview.sources.map((src) => {
                    const busy = busyItemId === src.id;
                    return (
                      <tr key={src.id} className="hover:bg-[#1C293B]/60">
                        <td className="py-3.5 px-5">
                          <p className="font-semibold text-white">{src.name}</p>
                          <p className="text-xs text-[#94A3B8]">{src.organization}</p>
                          <p className="text-[11px] text-slate-400 truncate max-w-xs">{src.url}</p>
                          {src.lastError && (
                            <p className="text-[11px] text-rose-300 mt-1">{src.lastError}</p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-slate-200">{src.defaultCategory}</td>
                        <td className="py-3.5 px-4 text-xs text-[#94A3B8] uppercase">{src.type}</td>
                        <td className="py-3.5 px-4 text-xs">
                          <span
                            className={`inline-block px-2 py-0.5 rounded font-semibold ${
                              src.lastStatus === 'ok'
                                ? 'bg-[#10B981]/15 text-[#10B981]'
                                : src.lastStatus === 'error'
                                ? 'bg-rose-950/60 text-rose-300'
                                : 'bg-[#1C293B] text-[#94A3B8]'
                            }`}
                          >
                            {src.lastStatus === 'ok'
                              ? `OK (${src.itemsDiscoveredCount} items)`
                              : src.lastStatus === 'error'
                              ? 'Error'
                              : 'Not checked'}
                          </span>
                          <p className="text-[11px] text-[#94A3B8] mt-1">
                            {formatDateTimeShort(src.lastCheckedAt)}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleSource(src)}
                            className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                              src.enabled
                                ? 'bg-[#10B981]/20 text-[#10B981]'
                                : 'bg-[#1C293B] text-[#94A3B8]'
                            }`}
                          >
                            {src.enabled ? 'Enabled' : 'Disabled'}
                          </button>
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleTestSource(src)}
                              title="Test Live Feed"
                              className="px-2.5 py-1 rounded-lg border border-[#263449] hover:border-[#10B981] text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                            >
                              {busy ? '...' : 'Test'}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteSource(src)}
                              aria-label={`Remove ${src.name}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: RESEARCH QUEUE */}
      {activeTab === 'research' && overview && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Discovered Financial Topics &amp; Duplicate Screening Queue
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Each feed item is date-verified, auto-classified into one of 8 FinovaX categories, and screened against existing articles before drafting.
              </p>
            </div>
            <button
              type="button"
              disabled={isRunningCycle}
              onClick={() => void handleRunCycle(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#263449] bg-[#1C293B] hover:border-[#10B981] text-xs font-semibold text-white cursor-pointer self-start"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
              <span>Refresh Queue from Feeds</span>
            </button>
          </div>

          {overview.researchQueue.length === 0 ? (
            <div className="fintech-card p-8 text-center space-y-3">
              <p className="text-sm text-[#94A3B8]">
                Research queue is currently empty. Click &ldquo;Refresh Queue from Feeds&rdquo; to scan CFPB, Federal Reserve, FDIC, FTC, SEC, NCUA, and U.S. Treasury feeds.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {overview.researchQueue.map((item) => {
                const busy = busyItemId === item.id;
                return (
                  <div
                    key={item.id}
                    className="fintech-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-[#10B981]">{item.suggestedCategory}</span>
                        <span className="text-[#94A3B8]">·</span>
                        <span className="text-slate-300">{item.sourceOrg}</span>
                        <span className="text-[#94A3B8]">·</span>
                        <span className="text-[#94A3B8]">{item.publishedAt.slice(0, 10)}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                            item.status === 'drafted'
                              ? 'bg-[#10B981]/15 text-[#10B981]'
                              : item.status === 'duplicate-skipped'
                              ? 'bg-slate-800 text-slate-300'
                              : item.status === 'failed'
                              ? 'bg-rose-950/60 text-rose-300'
                              : 'bg-amber-950/50 text-amber-300'
                          }`}
                        >
                          {item.status}
                        </span>
                        {item.similarityScore > 0 && (
                          <span className="text-[11px] text-[#94A3B8]">
                            Similarity: {(item.similarityScore * 100).toFixed(0)}%
                          </span>
                        )}
                      </div>
                      <h3 className="font-display text-sm sm:text-base font-bold text-white">
                        {item.headline}
                      </h3>
                      <p className="text-xs text-[#94A3B8] line-clamp-2">{item.summarySnippet}</p>
                      {item.duplicateOfTitle && item.status === 'duplicate-skipped' && (
                        <p className="text-[11px] text-amber-300">
                          Skipped duplicate of: &ldquo;{item.duplicateOfTitle}&rdquo;
                        </p>
                      )}
                      {item.error && (
                        <p className="text-[11px] text-rose-300">Error: {item.error}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#263449] text-xs font-semibold text-slate-200 hover:border-[#10B981]"
                      >
                        <span>Source</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>

                      {item.status !== 'drafted' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleGenerateFromResearch(item.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{busy ? 'Writing with AI...' : 'Research & Draft'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: DRAFTS & QUALITY GATE */}
      {activeTab === 'drafts' && overview && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Generated Drafts, Fact-Checking &amp; Quality Gate
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Inspect quality checks, SEO tags, source citations, and sync or approve articles to Blog Manager and the public blog.
              </p>
            </div>
            <button
              type="button"
              onClick={onSelectBlogManager}
              className="text-xs font-semibold text-[#10B981] hover:underline cursor-pointer self-start"
            >
              Open Blog Manager
            </button>
          </div>

          {overview.drafts.length === 0 ? (
            <div className="fintech-card p-8 text-center text-sm text-[#94A3B8]">
              No AI-generated drafts yet. Select a topic in the Research Queue or run the AI Autopilot cycle.
            </div>
          ) : (
            <div className="space-y-4">
              {overview.drafts.map((draft) => {
                const busy = busyItemId === draft.id;
                return (
                  <div key={draft.id} className="fintech-card p-5 sm:p-6 space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-[#10B981]">{draft.categoryLabel}</span>
                          <span className="text-[#94A3B8]">·</span>
                          <span className="text-[#94A3B8]">{draft.readTime}</span>
                          <span className="text-[#94A3B8]">·</span>
                          <span className="px-2 py-0.5 rounded bg-[#151F30] border border-[#263449] text-[11px] font-semibold text-slate-200">
                            {draft.sourceType === 'manual'
                              ? 'Manual (Exempt from AI Quota)'
                              : draft.offerMeta
                              ? 'Affiliate Offer SEO'
                              : 'AI Autopilot'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              draft.status === 'Published'
                                ? 'bg-[#10B981]/20 text-[#10B981]'
                                : draft.status === 'Awaiting Approval'
                                ? 'bg-amber-950/60 text-amber-300'
                                : 'bg-[#1C293B] text-slate-200'
                            }`}
                          >
                            {draft.status}
                          </span>
                          {draft.status === 'Published' && draft.publishedAt && (
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                isArticleFreshForPublicDisplay(draft.publishedAt)
                                  ? 'bg-[#10B981]/15 text-[#10B981]'
                                  : 'bg-slate-800 text-slate-300'
                              }`}
                            >
                              {isArticleFreshForPublicDisplay(draft.publishedAt)
                                ? `Public: ${getRemainingPublicDays(draft.publishedAt)}d left`
                                : 'Expired (>10d · Hidden Publicly)'}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              draft.qualityCheck.passed
                                ? 'bg-[#10B981]/15 text-[#10B981]'
                                : 'bg-rose-950/60 text-rose-300'
                            }`}
                          >
                            Quality {draft.qualityCheck.overallScore}/100 ({draft.qualityCheck.riskLevel} risk)
                          </span>
                          {draft.firestoreSyncedAt && (
                            <span className="text-[11px] text-[#10B981]">Synced to Blog Manager</span>
                          )}
                        </div>
                        <h3 className="font-display text-lg font-bold text-white">{draft.title}</h3>
                        <p className="text-xs text-[#94A3B8]">{draft.excerpt}</p>
                        <p className="text-[11px] text-slate-400">
                          Slug: <span className="font-mono">/blog/{draft.slug}</span> · Keywords:{' '}
                          {draft.keywords.slice(0, 5).join(', ')}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setInspectingDraft(draft)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#263449] bg-[#1C293B] hover:border-[#10B981] text-xs font-semibold text-white cursor-pointer"
                        >
                          <ShieldAlert className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                          <span>Safety Audit</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditModal(draft)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#263449] bg-[#1C293B] hover:border-[#10B981] text-xs font-semibold text-white cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                          <span>Edit</span>
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSyncDraftOnly(draft)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#263449] bg-[#1C293B] hover:border-[#10B981] text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                        >
                          <UploadCloud className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                          <span>Sync Blog Manager</span>
                        </button>

                        {draft.status !== 'Published' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handlePublishDraft(
                                draft,
                                draft.qualityCheck.blockingIssues.length > 0
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{busy ? 'Publishing...' : 'Approve & Publish'}</span>
                          </button>
                        ) : isArticleFreshForPublicDisplay(draft.publishedAt) ? (
                          <button
                            type="button"
                            onClick={() => onNavigatePublic(`blog/${draft.slug}`)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#10B981]/50 text-[#10B981] text-xs font-semibold cursor-pointer"
                          >
                            <span>View Live Article</span>
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPreviewExpiredArticle(draft)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#263449] bg-[#1C293B] text-slate-200 text-xs font-semibold cursor-pointer"
                          >
                            <span>Private Archive View</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteDraft(draft)}
                          aria-label={`Archive protection status for ${draft.title}`}
                          title="Historical articles are preserved permanently"
                          className="p-2 rounded-lg text-slate-500 hover:text-slate-300 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {draft.offerMeta && (
                      <div className="rounded-xl border border-[#10B981]/30 bg-[#1C293B] p-4 space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#10B981]">
                            Affiliate Partner: {draft.offerMeta.providerName} · {draft.offerMeta.productName}
                          </span>
                          <span className="text-[#94A3B8]">
                            CTA: &ldquo;{draft.offerMeta.ctaLabel}&rdquo;
                            {draft.offerMeta.offerExpiresAt
                              ? ` · Expires ${draft.offerMeta.offerExpiresAt.slice(0, 10)}`
                              : ''}
                          </span>
                        </div>
                        <p className="text-[#94A3B8]">{draft.offerMeta.disclosureText}</p>
                        {(draft.offerMeta.offerExpiredOrPaused ||
                          (draft.offerMeta.linkedOfferId &&
                            overview.pausedOfferIds?.includes(draft.offerMeta.linkedOfferId))) && (
                          <p className="text-amber-300 font-semibold">
                            Offer is paused or expired — public tracking CTA will stay suppressed until renewed or unpaused.
                          </p>
                        )}
                      </div>
                    )}

                    {draft.failureNote && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-950/30 px-3.5 py-2 text-xs text-amber-200">
                        {draft.failureNote}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 text-[11px] text-[#94A3B8]">
                      <span>Sources:</span>
                      {draft.sourceReferences.map((ref) => (
                        <a
                          key={ref.url}
                          href={ref.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#10B981] hover:underline"
                        >
                          {ref.publisher} ({ref.publishedAt})
                        </a>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: PUBLISHING CALENDAR & HISTORY */}
      {activeTab === 'calendar' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="fintech-card p-5 space-y-1">
              <p className="text-xs text-[#94A3B8]">ISO Week AI Quota (Manual Exempt)</p>
              <p className="font-display text-2xl font-bold text-white tabular-nums">
                {overview.weeklyAiQuota?.aiPublishedCount ?? overview.metrics.publishedThisWeek} /{' '}
                {overview.weeklyAiQuota?.limit ?? 3}
              </p>
              <p className="text-[11px] text-[#94A3B8]">
                {overview.weeklyAiQuota?.isoWeekKey || 'Current ISO Week'} · Strict max 3 AI articles/week
              </p>
            </div>
            <div className="fintech-card p-5 space-y-1">
              <p className="text-xs text-[#94A3B8]">10-Day Public Display Status</p>
              <p className="font-display text-2xl font-bold text-white tabular-nums">
                {overview.metrics.freshPublicCount ?? 0} Live · {overview.metrics.expiredHiddenCount ?? 0} Archived
              </p>
              <p className="text-[11px] text-[#94A3B8]">
                Expired (&gt;10 days) auto-hidden publicly &amp; preserved privately
              </p>
            </div>
            <div className="fintech-card p-5 space-y-1">
              <p className="text-xs text-[#94A3B8]">Next Scheduled Slot (M/W/F 9 AM ET)</p>
              <p className="font-display text-lg font-bold text-white">
                {overview.settings.automationEnabled
                  ? formatDateTimeShort(
                      overview.nextScheduledSlot?.scheduledAtIso || overview.settings.nextRunAt
                    )
                  : 'Paused'}
              </p>
              <p className="text-[11px] text-[#94A3B8]">
                Timezone: {overview.settings.timezone} · Slot:{' '}
                {overview.nextScheduledSlot?.slotKey || 'Mon/Wed/Fri 09:00 ET'}
              </p>
            </div>
          </div>

          <div className="fintech-card overflow-hidden">
            <div className="px-6 py-4 border-b border-[#263449]">
              <h2 className="font-display text-base font-bold text-white">
                Published Article History &amp; Private Archive ({publishedDrafts.length})
              </h2>
            </div>
            {publishedDrafts.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#94A3B8]">
                No published articles yet. Approve an AI draft or publish via Manual Publisher.
              </div>
            ) : (
              <div className="divide-y divide-[#263449]">
                {publishedDrafts.map((art) => {
                  const fresh = isArticleFreshForPublicDisplay(art.publishedAt);
                  return (
                    <div
                      key={art.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
                          <span className="font-semibold text-[#10B981]">{art.categoryLabel}</span>
                          <span>·</span>
                          <span>
                            {art.sourceType === 'manual' ? 'Manual Owner Article' : 'AI Article'}
                          </span>
                          <span>·</span>
                          <span>Published {formatDateTimeShort(art.publishedAt)}</span>
                          <span>·</span>
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              fresh
                                ? 'bg-[#10B981]/15 text-[#10B981]'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {fresh
                              ? `Public (${getRemainingPublicDays(art.publishedAt)}d remaining)`
                              : 'Expired (>10d · Private Archive)'}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-white">{art.title}</p>
                      </div>
                      {fresh ? (
                        <button
                          type="button"
                          onClick={() => onNavigatePublic(`blog/${art.slug}`)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#10B981] hover:underline cursor-pointer shrink-0"
                        >
                          <span>Open /blog/{art.slug}</span>
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPreviewExpiredArticle(art)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer shrink-0"
                        >
                          <span>Inspect Private Record</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: SETTINGS & EXECUTION LOGS */}
      {activeTab === 'settings-logs' && overview && (
        <div className="space-y-6">
          <div className="fintech-card p-6 space-y-5">
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Publishing Mode &amp; Safety Controls
              </h2>
              <p className="text-xs text-[#94A3B8] mt-1">
                Approval mode is enabled by default so important financial articles stay in your review queue until approved.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(
                [
                  {
                    mode: 'Manual' as PublishingMode,
                    title: 'Manual (Drafts Only)',
                    desc: 'AI generates drafts for editing. Nothing is published automatically.',
                  },
                  {
                    mode: 'Approval' as PublishingMode,
                    title: 'Approval Mode (Default)',
                    desc: 'AI researches, writes, and holds all articles in the Owner Approval Queue.',
                  },
                  {
                    mode: 'Controlled Auto-Publish' as PublishingMode,
                    title: 'Controlled Auto-Publish',
                    desc: 'Auto-publishes only when every quality/safety check passes and caps allow; high-risk news still waits for owner approval.',
                  },
                ]
              ).map((opt) => {
                const selected = overview.settings.mode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    disabled={settingsSaving}
                    onClick={() =>
                      void handleSettingsPatch(
                        { mode: opt.mode },
                        `Publishing mode updated to ${opt.mode}.`
                      )
                    }
                    className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#10B981] bg-[#10B981]/15'
                        : 'border-[#263449] bg-[#1C293B] hover:border-[#10B981]/50'
                    }`}
                  >
                    <p className="text-sm font-bold text-white">{opt.title}</p>
                    <p className="text-xs text-[#94A3B8] mt-1 leading-relaxed">{opt.desc}</p>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1">
                  Run Interval (Minutes)
                </label>
                <select
                  value={overview.settings.intervalMinutes}
                  disabled={settingsSaving}
                  onChange={(e) =>
                    void handleSettingsPatch(
                      { intervalMinutes: Number(e.target.value) },
                      'Updated scheduler interval.'
                    )
                  }
                  className="w-full px-3 py-2 rounded-lg text-sm"
                >
                  <option value={60}>Every 1 Hour</option>
                  <option value={180}>Every 3 Hours</option>
                  <option value={360}>Every 6 Hours</option>
                  <option value={720}>Every 12 Hours</option>
                  <option value={1440}>Daily (24 Hours)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1">
                  Daily Publish Limit
                </label>
                <select
                  value={overview.settings.dailyPublishLimit}
                  disabled={settingsSaving}
                  onChange={(e) =>
                    void handleSettingsPatch(
                      { dailyPublishLimit: Number(e.target.value) },
                      'Updated daily publish limit.'
                    )
                  }
                  className="w-full px-3 py-2 rounded-lg text-sm"
                >
                  {[1, 2, 3, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} article(s) / day
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1">
                  Weekly Publish Limit
                </label>
                <select
                  value={overview.settings.weeklyPublishLimit}
                  disabled={settingsSaving}
                  onChange={(e) =>
                    void handleSettingsPatch(
                      { weeklyPublishLimit: Number(e.target.value) },
                      'Updated weekly publish limit.'
                    )
                  }
                  className="w-full px-3 py-2 rounded-lg text-sm"
                >
                  {[1, 2, 3].map((n) => (
                    <option key={n} value={n}>
                      {n} AI article(s) / week
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1">
                  Min Quality Gate Score
                </label>
                <select
                  value={overview.settings.minQualityScore}
                  disabled={settingsSaving}
                  onChange={(e) =>
                    void handleSettingsPatch(
                      { minQualityScore: Number(e.target.value) },
                      'Updated quality gate threshold.'
                    )
                  }
                  className="w-full px-3 py-2 rounded-lg text-sm"
                >
                  {[85, 88, 90, 92, 95].map((n) => (
                    <option key={n} value={n}>
                      {n} / 100 minimum
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-6 pt-2 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200">
                <input
                  type="checkbox"
                  checked={overview.settings.requireApprovalForHighRisk}
                  onChange={(e) =>
                    void handleSettingsPatch(
                      { requireApprovalForHighRisk: e.target.checked },
                      'Updated high-risk regulatory approval rule.'
                    )
                  }
                  className="rounded"
                />
                <span>Require owner approval for high-impact regulatory or rate-change news</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200">
                <input
                  type="checkbox"
                  checked={overview.settings.autoInternalLinking}
                  onChange={(e) =>
                    void handleSettingsPatch(
                      { autoInternalLinking: e.target.checked },
                      'Updated automatic internal linking setting.'
                    )
                  }
                  className="rounded"
                />
                <span>Generate internal link suggestions to FinovaX guides &amp; category pages</span>
              </label>
            </div>
          </div>

          <div className="fintech-card overflow-hidden">
            <div className="px-6 py-4 border-b border-[#263449]">
              <h2 className="font-display text-base font-bold text-white">
                Automation Execution Logs
              </h2>
            </div>
            {overview.logs.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#94A3B8]">
                No execution logs recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-[#263449]">
                {overview.logs.map((log) => (
                  <div key={log.id} className="p-5 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded font-semibold uppercase ${
                            log.status === 'success'
                              ? 'bg-[#10B981]/15 text-[#10B981]'
                              : log.status === 'partial'
                              ? 'bg-amber-950/60 text-amber-300'
                              : log.status === 'failed'
                              ? 'bg-rose-950/60 text-rose-300'
                              : 'bg-[#1C293B] text-slate-300'
                          }`}
                        >
                          {log.status}
                        </span>
                        <span className="font-semibold text-white">Trigger: {log.trigger}</span>
                      </div>
                      <span className="text-[#94A3B8]">
                        {formatDateTimeShort(log.startedAt)} → {formatDateTimeShort(log.finishedAt)}
                      </span>
                    </div>
                    <p className="text-slate-200">{log.message}</p>
                    {log.errors.length > 0 && (
                      <ul className="list-disc list-inside text-rose-300 space-y-0.5 pt-1">
                        {log.errors.map((err, i) => (
                          <li key={i}>{err}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* QUALITY GATE INSPECTION MODAL */}
      {inspectingDraft && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1220]/80 backdrop-blur-xs"
          onClick={() => setInspectingDraft(null)}
        >
          <div
            className="bg-[#151F30] border border-[#263449] rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#10B981]">
                  Fact-Checking &amp; Financial Safety Gate
                </p>
                <h2 className="font-display text-lg font-bold text-white mt-0.5">
                  {inspectingDraft.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectingDraft(null)}
                className="p-2 rounded-lg border border-[#263449] text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#1C293B] border border-[#263449] p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-[#94A3B8]">Overall Audit Score</p>
                <p className="font-display text-2xl font-extrabold text-white">
                  {inspectingDraft.qualityCheck.overallScore} / 100
                </p>
              </div>
              <div className="text-right text-xs">
                <p className="font-semibold text-white">
                  Risk Level: {inspectingDraft.qualityCheck.riskLevel.toUpperCase()}
                </p>
                <p className="text-[#94A3B8]">{inspectingDraft.qualityCheck.summary}</p>
              </div>
            </div>

            <div className="space-y-2.5">
              {inspectingDraft.qualityCheck.checks.map((chk) => (
                <div
                  key={chk.id}
                  className="rounded-xl border border-[#263449] bg-[#1C293B] p-3.5 flex items-start gap-3 text-xs"
                >
                  {chk.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="font-semibold text-white">{chk.label}</p>
                    <p className="text-[#94A3B8] mt-0.5">{chk.detail}</p>
                  </div>
                </div>
              ))}
            </div>

            {inspectingDraft.internalLinks.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-white">Suggested Internal Links</p>
                <div className="space-y-1.5">
                  {inspectingDraft.internalLinks.map((lnk) => (
                    <div
                      key={lnk.targetPath}
                      className="rounded-lg border border-[#263449] bg-[#1C293B] px-3 py-2 text-xs flex items-center justify-between gap-2"
                    >
                      <span className="text-white">{lnk.label}</span>
                      <span className="font-mono text-[#10B981]">{lnk.targetPath}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* EDIT DRAFT MODAL */}
      {editingDraft && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1220]/80 backdrop-blur-xs"
          onClick={() => setEditingDraft(null)}
        >
          <div
            className="bg-[#151F30] border border-[#263449] rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  Edit Autopilot Article Draft &amp; SEO
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  Saving re-runs the Quality &amp; Financial Safety Gate and syncs updates to Blog Manager.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingDraft(null)}
                className="p-2 rounded-lg border border-[#263449] text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveDraftEdit} className="space-y-4 text-xs sm:text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Article Title
                  </label>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Category
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as FinancialCategoryLabel)}
                    className="w-full px-3 py-2 rounded-lg"
                  >
                    {FINANCIAL_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Target Schedule Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={editScheduledFor}
                    onChange={(e) => setEditScheduledFor(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    SEO Title
                  </label>
                  <input
                    type="text"
                    value={editSeoTitle}
                    onChange={(e) => setEditSeoTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    SEO Meta Description
                  </label>
                  <input
                    type="text"
                    value={editSeoDesc}
                    onChange={(e) => setEditSeoDesc(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1">
                  Excerpt / Summary
                </label>
                <textarea
                  rows={2}
                  value={editExcerpt}
                  onChange={(e) => setEditExcerpt(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1">
                  Article Body (Markdown)
                </label>
                <textarea
                  rows={10}
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg font-mono text-xs leading-relaxed"
                />
              </div>

              {editingDraft.offerMeta && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-[#263449] bg-[#1C293B] p-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-200 mb-1">
                      Offer CTA Label
                    </label>
                    <input
                      type="text"
                      value={editOfferCtaLabel}
                      onChange={(e) => setEditOfferCtaLabel(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-200 mb-1">
                      Offer Expiry Date
                    </label>
                    <input
                      type="date"
                      value={editOfferExpiresAt}
                      onChange={(e) => setEditOfferExpiresAt(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#263449]">
                <button
                  type="button"
                  onClick={() => setEditingDraft(null)}
                  className="px-4 py-2 rounded-lg border border-[#263449] text-xs font-semibold text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingDraft}
                  className="px-5 py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isSavingDraft ? 'Saving & Auditing...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRIVATE EXPIRED ARTICLE ARCHIVE MODAL */}
      {previewExpiredArticle && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1220]/80 backdrop-blur-xs"
          onClick={() => setPreviewExpiredArticle(null)}
        >
          <div
            className="bg-[#151F30] border border-[#263449] rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#263449] pb-4">
              <div>
                <p className="text-xs font-semibold text-[#10B981]">
                  Private Expired Article Record (&gt;10 Days · Hidden from Public Site &amp; Sitemap)
                </p>
                <h2 className="font-display text-xl font-bold text-white mt-1">
                  {previewExpiredArticle.title}
                </h2>
                <p className="text-xs text-[#94A3B8] mt-1">
                  Published {formatDateTimeShort(previewExpiredArticle.publishedAt)} · Category:{' '}
                  {previewExpiredArticle.categoryLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewExpiredArticle(null)}
                className="p-2 rounded-lg border border-[#263449] text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-white font-medium">{previewExpiredArticle.excerpt}</p>
            <div className="rounded-xl border border-[#263449] bg-[#1C293B] p-4 text-xs sm:text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
              {previewExpiredArticle.bodyMarkdown}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
