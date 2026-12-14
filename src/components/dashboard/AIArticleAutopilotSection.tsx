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
import { BLOG_ARTICLES } from '../../data/blog';
import {
  AutopilotArticleDraft,
  AutopilotOverviewResponse,
  AutopilotSource,
  FinancialCategoryLabel,
  PublishingMode,
  SourceFeedType,
  createAutopilotSource,
  deleteAutopilotDraftRequest,
  deleteAutopilotSource,
  fetchAutopilotOverview,
  generateDraftForResearchItem,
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
import { PageSlug } from '../../types';
import { ManagedArticleItem } from '../../types/dashboard';

type AutopilotTab =
  | 'overview'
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

interface AIArticleAutopilotSectionProps {
  existingWorkspaceDrafts: ManagedArticleItem[];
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

  // Edit Draft Modal State
  const [editingDraft, setEditingDraft] = useState<AutopilotArticleDraft | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSeoTitle, setEditSeoTitle] = useState('');
  const [editSeoDesc, setEditSeoDesc] = useState('');
  const [editCategory, setEditCategory] = useState<FinancialCategoryLabel>('Personal Loans');
  const [editExcerpt, setEditExcerpt] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editScheduledFor, setEditScheduledFor] = useState('');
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

  // Keep backend duplicate detector synced with all Blog Manager + Firestore titles
  useEffect(() => {
    const known = [
      ...BLOG_ARTICLES.map((a) => ({ title: a.title, slug: a.slug })),
      ...existingWorkspaceDrafts.map((d) => ({
        title: d.title,
        slug: d.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, ''),
      })),
    ];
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

  const openEditModal = (draft: AutopilotArticleDraft) => {
    setEditingDraft(draft);
    setEditTitle(draft.title);
    setEditSeoTitle(draft.seoTitle);
    setEditSeoDesc(draft.seoDescription);
    setEditCategory(draft.categoryLabel);
    setEditExcerpt(draft.excerpt);
    setEditBody(draft.bodyMarkdown);
    setEditScheduledFor(draft.scheduledFor ? draft.scheduledFor.slice(0, 10) : '');
  };

  const handleSaveDraftEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingDraft) return;
    setIsSavingDraft(true);
    setErrorMsg(null);
    try {
      const res = await updateAutopilotDraft(editingDraft.id, {
        title: editTitle,
        seoTitle: editSeoTitle,
        seoDescription: editSeoDesc,
        categoryLabel: editCategory,
        excerpt: editExcerpt,
        bodyMarkdown: editBody,
        scheduledFor: editScheduledFor || null,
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
                label: 'Sources Monitored',
                value: `${overview.metrics.sourcesMonitored} / ${overview.metrics.totalSources}`,
                sub: 'Enabled official US feeds & APIs',
                icon: Globe,
              },
              {
                label: 'New Topics Discovered',
                value: String(overview.metrics.newTopicsDiscovered),
                sub: 'Ready in research queue',
                icon: Rss,
              },
              {
                label: 'Articles Researched',
                value: String(overview.metrics.articlesResearched),
                sub: 'Synthesized with source checks',
                icon: BookOpen,
              },
              {
                label: 'Drafts Generated',
                value: String(overview.metrics.draftsGenerated),
                sub: `${overview.metrics.awaitingApproval} awaiting owner approval`,
                icon: FileText,
              },
              {
                label: 'Articles Awaiting Approval',
                value: String(overview.metrics.awaitingApproval),
                sub: `Publishing mode: ${overview.settings.mode}`,
                icon: ShieldCheck,
              },
              {
                label: 'Articles Published',
                value: String(overview.metrics.articlesPublished),
                sub: `${overview.metrics.publishedToday} today · ${overview.metrics.publishedThisWeek} this week`,
                icon: CheckCircle2,
              },
              {
                label: 'Failed Jobs / Feed Errors',
                value: String(overview.metrics.failedJobs),
                sub: overview.metrics.failedJobs === 0 ? 'All monitored jobs healthy' : 'Check Logs or Sources tab',
                icon: AlertTriangle,
              },
              {
                label: 'Schedule Window',
                value: overview.settings.automationEnabled ? 'Active' : 'Paused',
                sub: `Last: ${formatDateTimeShort(overview.metrics.lastAutomationRun)} · Next: ${formatDateTimeShort(overview.metrics.nextScheduledRun)}`,
                icon: Clock,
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
                        ) : (
                          <button
                            type="button"
                            onClick={() => onNavigatePublic(`blog/${draft.slug}`)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#10B981]/50 text-[#10B981] text-xs font-semibold cursor-pointer"
                          >
                            <span>View Live Article</span>
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteDraft(draft)}
                          aria-label={`Delete draft ${draft.title}`}
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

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
              <p className="text-xs text-[#94A3B8]">Daily Publish Cap</p>
              <p className="font-display text-2xl font-bold text-white tabular-nums">
                {overview.metrics.publishedToday} / {overview.settings.dailyPublishLimit}
              </p>
              <p className="text-[11px] text-[#94A3B8]">Rolling 24-hour ceiling</p>
            </div>
            <div className="fintech-card p-5 space-y-1">
              <p className="text-xs text-[#94A3B8]">Weekly Publish Cap</p>
              <p className="font-display text-2xl font-bold text-white tabular-nums">
                {overview.metrics.publishedThisWeek} / {overview.settings.weeklyPublishLimit}
              </p>
              <p className="text-[11px] text-[#94A3B8]">Rolling 7-day ceiling</p>
            </div>
            <div className="fintech-card p-5 space-y-1">
              <p className="text-xs text-[#94A3B8]">Next Scheduled Automation</p>
              <p className="font-display text-lg font-bold text-white">
                {overview.settings.automationEnabled
                  ? formatDateTimeShort(overview.settings.nextRunAt)
                  : 'Paused'}
              </p>
              <p className="text-[11px] text-[#94A3B8]">Timezone: {overview.settings.timezone}</p>
            </div>
          </div>

          <div className="fintech-card overflow-hidden">
            <div className="px-6 py-4 border-b border-[#263449]">
              <h2 className="font-display text-base font-bold text-white">
                Published Autopilot Article History ({publishedDrafts.length})
              </h2>
            </div>
            {publishedDrafts.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#94A3B8]">
                No Autopilot articles published yet. Approve a draft in the Drafts &amp; Quality Gate tab to publish it.
              </div>
            ) : (
              <div className="divide-y divide-[#263449]">
                {publishedDrafts.map((art) => (
                  <div
                    key={art.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
                        <span className="font-semibold text-[#10B981]">{art.categoryLabel}</span>
                        <span>·</span>
                        <span>Published {formatDateTimeShort(art.publishedAt)}</span>
                        <span>·</span>
                        <span>{art.autoPublished ? 'Controlled Auto-Publish' : 'Owner Approved'}</span>
                      </div>
                      <p className="text-sm font-bold text-white">{art.title}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigatePublic(`blog/${art.slug}`)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#10B981] hover:underline cursor-pointer shrink-0"
                    >
                      <span>Open /blog/{art.slug}</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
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
                  {[3, 5, 7, 10, 14].map((n) => (
                    <option key={n} value={n}>
                      {n} article(s) / week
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
                  {[70, 75, 78, 85, 90].map((n) => (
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
    </div>
  );
}
