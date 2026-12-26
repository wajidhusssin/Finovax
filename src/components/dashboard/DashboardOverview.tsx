import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Bot,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  Database,
  DollarSign,
  FileText,
  Info,
  MousePointerClick,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Rss,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  X,
} from 'lucide-react';

import { AutopilotOverviewResponse } from '../../services/autopilotService';
import { DatabaseRuntimeStatus } from '../../services/database/databaseService';
import {
  DashboardSectionId,
  ManagedArticleItem,
  ManagedOffer,
} from '../../types/dashboard';
import { isArticleFreshForPublicDisplay, getRemainingPublicDays } from '../../utils/articleFreshness';
import {
  AutopilotSubTab,
  formatShortDateTime,
  summarizeAffiliateOfferAlerts,
  summarizeQualityAndValidation,
} from '../../utils/dashboardAutopilotAlerts';
import { CategoryOffersChart } from './DashboardCharts';
import { PublishConfirmDetails, PublishConfirmModal } from './PublishConfirmModal';

interface DashboardOverviewProps {
  offers: ManagedOffer[];
  localDrafts: ManagedArticleItem[];
  freshPublicCount?: number;
  archivedBaselineCount?: number;
  dbStatus: DatabaseRuntimeStatus;
  autopilotOverview?: AutopilotOverviewResponse | null;
  isLoadingAutopilot?: boolean;
  autopilotError?: string | null;
  autopilotNotice?: string | null;
  isRunningAutopilotCycle?: boolean;
  autopilotSettingsSaving?: boolean;
  onDismissAutopilotError?: () => void;
  onDismissAutopilotNotice?: () => void;
  onToggleAutopilot?: () => Promise<void>;
  onRunAutopilotCycle?: (discoverOnly: boolean) => Promise<void>;
  onRefreshAutopilot?: () => Promise<void>;
  onOpenAutopilotTab?: (tab: AutopilotSubTab) => void;
  onSelectSection: (section: DashboardSectionId) => void;
}

export function DashboardOverview({
  offers,
  localDrafts,
  freshPublicCount = 0,
  archivedBaselineCount = 6,
  dbStatus,
  autopilotOverview = null,
  isLoadingAutopilot = false,
  autopilotError = null,
  autopilotNotice = null,
  isRunningAutopilotCycle = false,
  autopilotSettingsSaving = false,
  onDismissAutopilotError,
  onDismissAutopilotNotice,
  onToggleAutopilot,
  onRunAutopilotCycle,
  onRefreshAutopilot,
  onOpenAutopilotTab,
  onSelectSection,
}: DashboardOverviewProps) {
  const [confirmAutoRunDetails, setConfirmAutoRunDetails] =
    useState<PublishConfirmDetails | null>(null);

  const totalOffers = offers.length;
  const activeOffers = offers.filter((o) => o.status === 'Active').length;

  const localPublishedCount = localDrafts.filter((d) => d.status === 'Published').length;
  const totalArticles = archivedBaselineCount + localDrafts.length;
  const publishedArticles = freshPublicCount > 0 ? freshPublicCount : localPublishedCount;

  const offerBadge = dbStatus.canPersistToCloud ? 'Firestore Live' : 'Demo Local';
  const offerNote = dbStatus.canPersistToCloud
    ? 'Firestore affiliateOffers'
    : 'Local browser storage';

  const offerAlerts = useMemo(
    () => summarizeAffiliateOfferAlerts(offers, autopilotOverview),
    [offers, autopilotOverview]
  );

  const qualitySummary = useMemo(
    () => summarizeQualityAndValidation(autopilotOverview),
    [autopilotOverview]
  );

  const weeklyUsed =
    autopilotOverview?.weeklyAiQuota?.aiPublishedCount ??
    autopilotOverview?.metrics.publishedThisWeek ??
    0;
  const weeklyLimit =
    autopilotOverview?.weeklyAiQuota?.limit ??
    autopilotOverview?.settings.weeklyPublishLimit ??
    3;
  const weeklyRemaining = Math.max(0, weeklyLimit - weeklyUsed);
  const weeklyPercent = Math.min(100, Math.round((weeklyUsed / Math.max(1, weeklyLimit)) * 100));
  const quotaExhausted = weeklyUsed >= weeklyLimit;

  const recentPublishedHistory = useMemo(
    () =>
      (autopilotOverview?.drafts || [])
        .filter((d) => d.status === 'Published')
        .sort((a, b) => (b.publishedAt || b.updatedAt).localeCompare(a.publishedAt || a.updatedAt))
        .slice(0, 4),
    [autopilotOverview]
  );

  const recentExecutionLogs = useMemo(
    () => (autopilotOverview?.logs || []).slice(0, 4),
    [autopilotOverview]
  );

  const handleRequestRunAutopilot = () => {
    if (!onRunAutopilotCycle || !autopilotOverview) return;
    const mode = autopilotOverview.settings.mode;
    const isAutoPublish = mode === 'Controlled Auto-Publish';
    setConfirmAutoRunDetails({
      actionEyebrow: 'Confirm Manual AI Autopilot Run',
      title: `Trigger AI Autopilot Cycle (${mode})`,
      categoryLabel: 'All 8 FinovaX Financial Categories',
      sourceLabel: `${mode} Pipeline`,
      willConsumeAiQuota: false,
      quotaNote: isAutoPublish
        ? quotaExhausted
          ? '(Quota full — new drafts held for approval)'
          : '(Auto-publishes only if 85+ & under cap)'
        : '(Holds new drafts for owner review)',
      weeklyAiUsed: weeklyUsed,
      weeklyAiLimit: weeklyLimit,
      warnings: isAutoPublish
        ? [
            `Controlled Auto-Publish is enabled. Qualifying drafts scoring ${autopilotOverview.settings.minQualityScore}/100+ with zero blocking issues may publish live automatically up to your ${weeklyLimit}/week quota (${weeklyRemaining} remaining).`,
          ]
        : [
            `${mode} mode is active. This run will scan enabled U.S. regulatory feeds and draft queued topics into "${
              mode === 'Manual' ? 'Draft' : 'Awaiting Approval'
            }" — nothing will go live without explicit owner publishing approval.`,
          ],
      windowNote:
        'Published articles appear publicly on the FinovaX Blog for a strict 10-day window and then move automatically to your private owner archive.',
      confirmLabel: 'Confirm & Run Autopilot',
      isLoading: isRunningAutopilotCycle,
    });
  };

  const kpiCards = [
    {
      label: 'Total Offers',
      value: String(totalOffers),
      note: offerNote,
      badge: offerBadge,
      isDemo: false,
      icon: Briefcase,
    },
    {
      label: 'Active Offers',
      value: String(activeOffers),
      note: `${totalOffers - activeOffers} inactive / paused`,
      badge: offerBadge,
      isDemo: false,
      icon: CheckCircle2,
    },
    {
      label: 'Total Articles',
      value: String(totalArticles),
      note: `${localDrafts.length} workspace · ${archivedBaselineCount} private baseline`,
      badge: 'Archive + Drafts',
      isDemo: false,
      icon: FileText,
    },
    {
      label: 'Published Articles',
      value: String(publishedArticles),
      note: 'Live on public Blog (10-day window)',
      badge: '10-Day Live',
      isDemo: false,
      icon: BookOpen,
    },
    {
      label: 'Affiliate Clicks',
      value: '—',
      note: 'Unavailable until affiliate click postbacks are connected',
      badge: 'Tracking not connected',
      isDemo: true,
      icon: MousePointerClick,
    },
    {
      label: 'Conversions',
      value: '—',
      note: 'Unavailable until verified conversion events are received',
      badge: 'Tracking not connected',
      isDemo: true,
      icon: Target,
    },
    {
      label: 'Pending Commissions',
      value: '—',
      note: 'No verified commission ledger is connected',
      badge: 'Not connected',
      isDemo: true,
      icon: Clock,
    },
    {
      label: 'Paid Commissions',
      value: '—',
      note: 'No verified payout records are connected',
      badge: 'Not connected',
      isDemo: true,
      icon: DollarSign,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Database Architecture & Demo Data Indicator */}
      <div className="fintech-card p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#10B981]/12 text-[#059669] flex items-center justify-center shrink-0">
            {dbStatus.canPersistToCloud ? (
              <Database className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Info className="w-5 h-5" aria-hidden="true" />
            )}
          </div>
          <div className="space-y-1 text-xs sm:text-sm text-slate-600">
            <p className="font-display font-bold text-[#10243A]">{dbStatus.statusTitle}</p>
            <p>{dbStatus.statusMessage}</p>
            <p className="text-xs text-slate-500">
              Affiliate Clicks, Conversions, Pending Commissions, and Paid Commissions remain{' '}
              <span className="font-semibold text-[#10243A]">
                demo placeholders only (not real earnings)
              </span>{' '}
              until live affiliate network postbacks are connected.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onSelectSection('manage-offers')}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer shadow-xs"
        >
          <span>Manage Affiliate Offers</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Autopilot Feedback Alerts */}
      {autopilotError && (
        <div
          role="alert"
          className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 flex items-start justify-between gap-3 text-xs sm:text-sm text-rose-800"
        >
          <span className="inline-flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{autopilotError}</span>
          </span>
          {onDismissAutopilotError && (
            <button
              type="button"
              onClick={onDismissAutopilotError}
              aria-label="Dismiss autopilot error"
              className="hover:opacity-80 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {autopilotNotice && (
        <div
          role="status"
          className="rounded-xl bg-[#059669]/[0.08] border border-[#059669]/30 px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-[#10243A]"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" aria-hidden="true" />
            <span>{autopilotNotice}</span>
          </span>
          {onDismissAutopilotNotice && (
            <button
              type="button"
              onClick={onDismissAutopilotNotice}
              aria-label="Dismiss autopilot notice"
              className="text-slate-500 hover:text-[#10243A] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* AI Autopilot Status, Weekly Quota (3/week) & Quick Controls */}
      <div className="fintech-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-slate-200/80 pb-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-[#059669]">
                <Bot className="w-4 h-4" aria-hidden="true" />
                <span>AI Article Autopilot</span>
              </span>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span
                className={`px-2 py-0.5 rounded-md font-semibold ${
                  autopilotOverview?.settings.automationEnabled
                    ? 'bg-[#059669]/12 text-[#059669]'
                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}
              >
                {isLoadingAutopilot && !autopilotOverview
                  ? 'Checking Status...'
                  : autopilotOverview?.settings.automationEnabled
                  ? 'Schedule Active'
                  : 'Schedule Paused'}
              </span>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span
                className={`px-2 py-0.5 rounded-md font-semibold ${
                  autopilotOverview?.aiConfigured
                    ? 'bg-[#059669]/12 text-[#059669]'
                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}
              >
                {autopilotOverview?.aiConfigured ? 'Gemini Writer Ready' : 'GEMINI_API_KEY Missing'}
              </span>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span className="font-semibold text-[#10243A]">
                Mode: {autopilotOverview?.settings.mode || 'Approval'}
              </span>
            </div>

            <p className="text-xs sm:text-sm text-slate-600">
              {autopilotOverview?.settings.lastRunMessage ||
                'Automated U.S. financial source monitoring, duplicate screening, and YMYL quality validation (Mon/Wed/Fri 9:00 AM ET).'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onToggleAutopilot && autopilotOverview && (
              <button
                type="button"
                disabled={autopilotSettingsSaving}
                onClick={() => void onToggleAutopilot()}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                  autopilotOverview.settings.automationEnabled
                    ? 'border-amber-200 bg-amber-50 text-amber-800 hover:opacity-90'
                    : 'border-[#059669]/30 bg-[#059669]/10 text-[#059669] hover:bg-[#059669]/20'
                }`}
              >
                {autopilotOverview.settings.automationEnabled ? (
                  <>
                    <PauseCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pause Autopilot</span>
                  </>
                ) : (
                  <>
                    <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Resume Autopilot</span>
                  </>
                )}
              </button>
            )}

            {onRunAutopilotCycle && (
              <>
                <button
                  type="button"
                  disabled={isRunningAutopilotCycle || !autopilotOverview}
                  onClick={() => void onRunAutopilotCycle(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:border-[#059669] text-xs font-semibold text-[#10243A] cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Rss className="w-3.5 h-3.5 text-[#059669]" aria-hidden="true" />
                  <span>{isRunningAutopilotCycle ? 'Running...' : 'Scan Feeds'}</span>
                </button>
                <button
                  type="button"
                  disabled={isRunningAutopilotCycle || !autopilotOverview}
                  onClick={handleRequestRunAutopilot}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50 shadow-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isRunningAutopilotCycle ? 'Running Cycle...' : 'Trigger Run Now'}</span>
                </button>
              </>
            )}

            {onRefreshAutopilot && (
              <button
                type="button"
                onClick={() => void onRefreshAutopilot()}
                aria-label="Refresh autopilot metrics"
                title="Refresh Autopilot Metrics"
                className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-[#059669] hover:border-[#059669] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Autopilot Operational Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* Next Scheduled Run */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
              <span>Next Scheduled Run</span>
              <Calendar className="w-4 h-4 text-[#059669]" aria-hidden="true" />
            </div>
            <p className="font-display text-base font-bold text-[#10243A] tabular-nums">
              {!autopilotOverview
                ? 'Loading...'
                : autopilotOverview.settings.automationEnabled
                ? formatShortDateTime(
                    autopilotOverview.nextScheduledSlot?.scheduledAtIso ||
                      autopilotOverview.metrics.nextScheduledRun
                  )
                : 'Scheduler Paused'}
            </p>
            <p className="text-[11px] text-slate-500">
              {autopilotOverview?.nextScheduledSlot?.slotKey
                ? `Slot ${autopilotOverview.nextScheduledSlot.slotKey} · `
                : 'Mon/Wed/Fri 9:00 AM ET · '}
              Last run: {formatShortDateTime(autopilotOverview?.metrics.lastAutomationRun)}
            </p>
          </div>

          {/* Weekly Publishing Quota (3/week) */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
              <span>Weekly AI Quota (Max {weeklyLimit}/wk)</span>
              <ShieldCheck className="w-4 h-4 text-[#059669]" aria-hidden="true" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-display text-lg font-extrabold text-[#10243A] tabular-nums">
                {weeklyUsed} / {weeklyLimit} published
              </p>
              <span
                className={`text-[11px] font-semibold tabular-nums ${
                  quotaExhausted ? 'text-amber-700' : 'text-[#059669]'
                }`}
              >
                {quotaExhausted ? 'Quota full' : `${weeklyRemaining} left`}
              </span>
            </div>
            <div
              className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden"
              role="progressbar"
              aria-valuenow={weeklyUsed}
              aria-valuemin={0}
              aria-valuemax={weeklyLimit}
              aria-label="Weekly AI publishing quota progress"
            >
              <div
                className={`h-full rounded-full transition-all ${
                  quotaExhausted ? 'bg-amber-500' : 'bg-[#059669]'
                }`}
                style={{ width: `${weeklyPercent}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-500">
              {autopilotOverview?.weeklyAiQuota?.isoWeekKey || 'Current ISO Week'} · Manual articles exempt
            </p>
          </div>

          {/* Research Queue & Approval Queue */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
              <span>Research &amp; Approval Queue</span>
              <Activity className="w-4 h-4 text-[#059669]" aria-hidden="true" />
            </div>
            <p className="font-display text-base font-bold text-[#10243A] tabular-nums">
              {autopilotOverview?.metrics.awaitingApproval ?? 0} awaiting ·{' '}
              {autopilotOverview?.metrics.newTopicsDiscovered ?? 0} queued
            </p>
            <div className="flex items-center gap-3 text-[11px] pt-0.5">
              <button
                type="button"
                onClick={() =>
                  onOpenAutopilotTab
                    ? onOpenAutopilotTab('drafts')
                    : onSelectSection('ai-article-autopilot')
                }
                className="font-semibold text-[#059669] hover:underline cursor-pointer"
              >
                Review Drafts
              </button>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() =>
                  onOpenAutopilotTab
                    ? onOpenAutopilotTab('research')
                    : onSelectSection('ai-article-autopilot')
                }
                className="font-semibold text-[#059669] hover:underline cursor-pointer"
              >
                Research Queue
              </button>
            </div>
          </div>

          {/* AI Quality Score & Validation Health */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
              <span>AI Content Quality Gate</span>
              <ShieldAlert
                className={`w-4 h-4 ${
                  qualitySummary.totalAlertCount > 0 ? 'text-amber-700' : 'text-[#059669]'
                }`}
                aria-hidden="true"
              />
            </div>
            <p className="font-display text-base font-bold text-[#10243A] tabular-nums">
              {qualitySummary.averageScore !== null
                ? `${qualitySummary.averageScore}/100 avg`
                : 'No drafts yet'}
            </p>
            <p className="text-[11px] text-slate-500 tabular-nums">
              {qualitySummary.passingDraftsCount}/{qualitySummary.totalDrafts} passed (min{' '}
              {autopilotOverview?.settings.minQualityScore ?? 85}) ·{' '}
              <span
                className={
                  qualitySummary.totalAlertCount > 0
                    ? 'font-semibold text-amber-700'
                    : 'text-[#059669]'
                }
              >
                {qualitySummary.totalAlertCount} validation alert(s)
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Actionable Validation & Affiliate Offer Alerts */}
      {(qualitySummary.totalAlertCount > 0 || offerAlerts.totalAttentionCount > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {qualitySummary.totalAlertCount > 0 && (
            <div
              role="alert"
              className="fintech-card border-rose-200 bg-rose-50 p-5 space-y-3 text-xs sm:text-sm text-rose-800"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="font-display font-bold text-[#10243A]">
                      Failed Validation &amp; Quality Alerts ({qualitySummary.totalAlertCount})
                    </p>
                    <p className="text-xs">
                      {qualitySummary.failingDrafts.length} draft(s) failed the Quality Gate,{' '}
                      {qualitySummary.failedResearchItems.length} research item(s) failed, and{' '}
                      {qualitySummary.errorSources.length} source feed(s) reported errors.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onOpenAutopilotTab
                      ? onOpenAutopilotTab('drafts')
                      : onSelectSection('ai-article-autopilot')
                  }
                  className="px-3 py-1.5 rounded-lg bg-[#10243A] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Inspect &amp; Fix
                </button>
              </div>
              {qualitySummary.failingDrafts.length > 0 && (
                <ul className="space-y-1 text-xs pl-7 list-disc">
                  {qualitySummary.failingDrafts.slice(0, 3).map((draft) => (
                    <li key={draft.id}>
                      <span className="font-semibold">{draft.title}</span> — Score{' '}
                      <span className="tabular-nums font-semibold">
                        {draft.qualityCheck.overallScore}/100
                      </span>
                      {draft.qualityCheck.blockingIssues[0]
                        ? ` (${draft.qualityCheck.blockingIssues[0]})`
                        : ''}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {offerAlerts.totalAttentionCount > 0 && (
            <div
              role="status"
              className="fintech-card border-amber-200 bg-amber-50 p-5 space-y-3 text-xs sm:text-sm text-amber-800"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="font-display font-bold text-[#10243A]">
                      Affiliate Offers Status &amp; Expiry Alerts ({offerAlerts.totalAttentionCount})
                    </p>
                    <p className="text-xs">
                      {offerAlerts.inactiveOffers.length} catalog offer(s) paused/inactive ·{' '}
                      {offerAlerts.expiredOrPausedDrafts.length} article offer(s) expired or paused (CTA suppressed) ·{' '}
                      {offerAlerts.expiringSoonDrafts.length} expiring within 3 days.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectSection('manage-offers')}
                  className="px-3 py-1.5 rounded-lg bg-[#10243A] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Manage Offers
                </button>
              </div>
              {(offerAlerts.expiredOrPausedDrafts.length > 0 ||
                offerAlerts.expiringSoonDrafts.length > 0) && (
                <ul className="space-y-1 text-xs pl-7 list-disc">
                  {offerAlerts.expiredOrPausedDrafts.slice(0, 2).map((item) => (
                    <li key={item.draft.id}>
                      <span className="font-semibold">
                        {item.draft.offerMeta?.providerName} · {item.draft.offerMeta?.productName}
                      </span>{' '}
                      — {item.reason === 'expired' ? 'Expired' : 'Paused'} (public CTA suppressed)
                    </li>
                  ))}
                  {offerAlerts.expiringSoonDrafts.slice(0, 2).map((item) => (
                    <li key={item.draft.id}>
                      <span className="font-semibold">
                        {item.draft.offerMeta?.providerName} · {item.draft.offerMeta?.productName}
                      </span>{' '}
                      — Expires in {item.daysUntilExpiry}d ({item.expiresAt?.slice(0, 10)})
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* 8 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="fintech-card p-5 flex flex-col justify-between gap-3 transition-shadow duration-150 hover:shadow-[0_8px_22px_rgba(16,36,58,0.07)]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <span className="block text-xs font-semibold text-slate-500">
                    {card.label}
                  </span>
                  <span
                    className={`inline-block text-[11px] font-semibold ${
                      card.isDemo ? 'text-amber-700' : 'text-[#059669]'
                    }`}
                  >
                    {card.badge}
                  </span>
                </div>
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    card.isDemo
                      ? 'bg-amber-50 text-amber-700 border border-amber-200/70'
                      : 'bg-[#10B981]/10 text-[#059669] border border-[#10B981]/20'
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </div>
              </div>

              <div>
                <p className="font-display text-2xl sm:text-[26px] font-extrabold text-[#10243A] tracking-tight tabular-nums leading-tight">
                  {card.value}
                </p>
                <p className="mt-1 text-xs text-slate-500">{card.note}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Publishing History & Latest Execution Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 fintech-card overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#10243A]">
                Publishing History &amp; 10-Day Live Status
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {autopilotOverview?.metrics.freshPublicCount ?? publishedArticles} live publicly ·{' '}
                {autopilotOverview?.metrics.expiredHiddenCount ?? 0} private archive
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onOpenAutopilotTab
                  ? onOpenAutopilotTab('calendar')
                  : onSelectSection('ai-article-autopilot')
              }
              className="text-xs font-semibold text-[#059669] hover:underline cursor-pointer whitespace-nowrap"
            >
              Open History
            </button>
          </div>

          {recentPublishedHistory.length === 0 ? (
            <div className="p-6 text-xs sm:text-sm text-slate-500">
              No Autopilot or Manual Publisher history recorded yet. Approve a draft or use Manual Publisher to publish live for 10 days.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentPublishedHistory.map((item) => {
                const fresh = isArticleFreshForPublicDisplay(item.publishedAt);
                const daysLeft = getRemainingPublicDays(item.publishedAt);
                return (
                  <div
                    key={item.id}
                    className="px-6 py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-semibold text-[#10243A] truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {item.categoryLabel} ·{' '}
                        {item.sourceType === 'manual' ? 'Manual' : 'AI'} · Score{' '}
                        {item.qualityCheck.overallScore}/100 · Published{' '}
                        {formatShortDateTime(item.publishedAt)}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 tabular-nums ${
                        fresh
                          ? 'bg-[#10B981]/12 text-[#059669]'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {fresh ? `${daysLeft}d live` : 'Archived (>10d)'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 fintech-card overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#10243A]">
                Recent Execution Logs
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Scheduled &amp; manual pipeline activity, sources checked, and error flags
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onOpenAutopilotTab
                  ? onOpenAutopilotTab('settings-logs')
                  : onSelectSection('ai-article-autopilot')
              }
              className="text-xs font-semibold text-[#059669] hover:underline cursor-pointer whitespace-nowrap"
            >
              View All Logs
            </button>
          </div>

          {recentExecutionLogs.length === 0 ? (
            <div className="p-6 text-xs sm:text-sm text-slate-500">
              No pipeline execution logs yet. Click &ldquo;Scan Feeds&rdquo; or &ldquo;Trigger Run Now&rdquo; above to log a run.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentExecutionLogs.map((log) => (
                <div key={log.id} className="px-6 py-3.5 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md font-semibold uppercase text-[10px] ${
                          log.status === 'success'
                            ? 'bg-[#10B981]/12 text-[#059669]'
                            : log.status === 'partial'
                            ? 'bg-amber-50 text-amber-800'
                            : log.status === 'failed'
                            ? 'bg-rose-50 text-rose-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {log.status}
                      </span>
                      <span className="font-semibold text-[#10243A] capitalize">
                        {log.trigger}
                      </span>
                    </div>
                    <span className="text-slate-500 tabular-nums">
                      {formatShortDateTime(log.finishedAt)}
                    </span>
                  </div>
                  <p className="text-slate-600 line-clamp-1">{log.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 fintech-card p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold text-[#10243A]">
                Affiliate Performance
              </h2>
              <p className="text-xs sm:text-sm text-slate-600">
                Live performance charts will appear after verified affiliate network events are connected.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { label: 'Clicks', detail: 'Awaiting click postbacks' },
              { label: 'Conversions', detail: 'Awaiting conversion events' },
              { label: 'Commissions', detail: 'Awaiting verified ledger' },
            ].map((item) => (
              <div key={item.label} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-xs font-semibold text-slate-500">{item.label}</p>
                <p className="mt-2 text-xl font-bold text-slate-400 tabular-nums">—</p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{item.detail}</p>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-slate-500">
            Sample/demo performance figures are intentionally excluded from the owner dashboard.
          </p>
        </div>
        <div className="lg:col-span-5">
          <CategoryOffersChart offers={offers} />
        </div>
      </div>

      {/* Recent Offers Snapshot */}
      <div className="fintech-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#10243A]">
              Recent Affiliate Offers ({dbStatus.canPersistToCloud ? 'Firestore' : 'Demo Local Storage'})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {dbStatus.canPersistToCloud
                ? 'Private owner records stored in Firestore affiliateOffers'
                : 'Sample prototype entries stored locally until Firebase credentials are configured'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectSection('manage-offers')}
            className="text-xs sm:text-sm font-semibold text-[#059669] hover:text-[#047857] hover:underline cursor-pointer whitespace-nowrap"
          >
            Open Full Manager
          </button>
        </div>

        {offers.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-3 bg-white">
            <p className="text-sm font-semibold text-[#10243A]">No real activity yet.</p>
            <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
              Your performance statistics and managed offers will appear here when genuine data is recorded.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] uppercase tracking-wider font-semibold text-slate-500">
                  <th className="py-3 px-6">Product &amp; Provider</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Commission</th>
                  <th className="py-3 px-4">Approval</th>
                  <th className="py-3 px-6 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {offers.slice(0, 5).map((offer) => (
                  <tr key={offer.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-6">
                      <p className="font-semibold text-[#10243A]">{offer.productName}</p>
                      <p className="text-xs text-slate-500">{offer.providerName}</p>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">{offer.categorySlug}</td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-700 tabular-nums">
                      {offer.commissionType} · {offer.commissionAmount}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-medium text-slate-600">
                      {offer.approvalStatus}
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold ${
                          offer.status === 'Active'
                            ? 'bg-[#10B981]/12 text-[#047857]'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {offer.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <PublishConfirmModal
        details={confirmAutoRunDetails}
        onCancel={() => setConfirmAutoRunDetails(null)}
        onConfirm={() => {
          setConfirmAutoRunDetails(null);
          if (onRunAutopilotCycle) {
            void onRunAutopilotCycle(false);
          }
        }}
      />
    </div>
  );
}
