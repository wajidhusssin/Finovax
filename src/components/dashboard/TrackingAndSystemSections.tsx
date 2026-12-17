import { FormEvent, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Info,
  Lock,
  Play,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  DEMO_CONVERSIONS,
  DEMO_OVERVIEW_METRICS,
  DEMO_WEEKLY_PERFORMANCE,
} from '../../data/dashboardDemo';
import {
  AffiliateClickDoc,
  CommissionDoc,
  ConversionDoc,
  buildAffiliateTrackingPath,
  buildCommissionReportSummary,
  buildRealCommissionsCsv,
  formatUsdCents,
} from '../../services/database/collections';
import {
  refreshSignedInOwnerVerification,
  sendOwnerVerificationEmail,
} from '../../services/authService';
import { DatabaseRuntimeStatus } from '../../services/database/databaseService';
import { testFirestoreConnection } from '../../services/firebase/firebaseClient';
import { sanitizeExternalUrl } from '../../services/storageService';
import {
  AutomationRule,
  DemoOwnerSession,
  ManagedOffer,
} from '../../types/dashboard';
import { DemoPerformanceChart } from './DashboardCharts';
import { AdminActiveSessionsPanel } from './AdminActiveSessionsPanel';
import {
  AdminAutoLogoutSettings,
  DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS,
  MAX_INACTIVITY_TIMEOUT_MINUTES,
  MAX_WARNING_SECONDS,
  MIN_INACTIVITY_TIMEOUT_MINUTES,
  MIN_WARNING_SECONDS,
  formatActiveAutoLogoutSummary,
  getMaxAllowedWarningSeconds,
  validateAdminAutoLogoutInput,
} from '../../utils/adminSecuritySettings';
import { AdminSecurityEvent, PublicAdminSessionView } from '../../utils/adminSessions';

/* 6. Affiliate Link Tracking */
interface LinkTrackingSectionProps {
  offers: ManagedOffer[];
  affiliateClicks: AffiliateClickDoc[];
  dbStatus: DatabaseRuntimeStatus;
  isLoading: boolean;
  dbError: string | null;
  onRefreshTracking: () => Promise<void>;
}

export function LinkTrackingSection({
  offers,
  affiliateClicks,
  dbStatus,
  isLoading,
  dbError,
  onRefreshTracking,
}: LinkTrackingSectionProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [showSyncNotice, setShowSyncNotice] = useState(false);
  const [pathError, setPathError] = useState<string | null>(null);

  const realClicksByOffer = affiliateClicks.reduce<Record<string, number>>((acc, click) => {
    if (!click.isDemoSeed) {
      acc[click.offerId] = (acc[click.offerId] ?? 0) + 1;
    }
    return acc;
  }, {});

  const demoClicksByOffer = affiliateClicks.reduce<Record<string, number>>((acc, click) => {
    if (click.isDemoSeed) {
      acc[click.offerId] = (acc[click.offerId] ?? 0) + 1;
    }
    return acc;
  }, {});

  const totalRealClicks = affiliateClicks.filter((c) => !c.isDemoSeed).length;

  const handleSyncLiveClickCheck = async () => {
    setIsSyncing(true);
    setPathError(null);
    await onRefreshTracking();
    setIsSyncing(false);
    setShowSyncNotice(true);
  };

  const handleCopyPath = async (offer: ManagedOffer) => {
    setPathError(null);
    const prepared = buildAffiliateTrackingPath(
      offer.id,
      offer.categorySlug,
      offer.affiliateUrl
    );
    if (!prepared.valid) {
      setPathError(
        prepared.reason || 'Unable to build a valid tracking path for this offer.'
      );
      return;
    }
    const trackingUrl = `${window.location.origin}${prepared.relativePath}`;
    try {
      await navigator.clipboard.writeText(trackingUrl);
      setCopiedId(offer.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(offer.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    }
  };

  return (
    <div className="space-y-6">
      <div className="fintech-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 text-xs sm:text-sm text-slate-600">
          <Info className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p>
              {dbStatus.canPersistToCloud
                ? `Loaded ${offers.length} offer${offers.length === 1 ? '' : 's'} from your owner-only Firestore affiliateOffers collection and ${totalRealClicks} recorded live click${totalRealClicks === 1 ? '' : 's'} from affiliateClicks.`
                : 'Showing local offer catalog. Sign in with your verified owner Firebase account to inspect Firestore affiliateOffers and affiliateClicks.'}
            </p>
            <p className="text-xs text-slate-500">
              Prepared redirect paths (<span className="font-mono">/go/{'{offerId}'}?category=...</span>) are ready for a future server-side redirect endpoint. Demo clicks are illustrative only and separated from live Firestore click counts.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={isSyncing || isLoading}
          onClick={() => void handleSyncLiveClickCheck()}
          className="px-4 py-2 rounded-lg border border-slate-300 hover:border-[#10243A] disabled:opacity-60 text-xs font-semibold text-[#10243A] whitespace-nowrap cursor-pointer"
        >
          {isSyncing ? 'Checking...' : 'Sync Live Clicks'}
        </button>
      </div>

      {dbError && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-800"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{dbError}</span>
        </div>
      )}

      {pathError && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-800"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{pathError}</span>
        </div>
      )}

      {showSyncNotice && (
        <div
          role="status"
          className="bg-[#10243A] text-white rounded-xl px-5 py-3.5 text-xs sm:text-sm flex items-start justify-between gap-4"
        >
          <span>
            {dbStatus.canPersistToCloud
              ? `Checked Firestore (${offers.length} offer${offers.length === 1 ? '' : 's'} in affiliateOffers, ${totalRealClicks} live click record${totalRealClicks === 1 ? '' : 's'} in affiliateClicks). Server-side redirect tracking (/go/{offerId}) is not configured yet, so live outbound clicks are not captured automatically and no live click counts are fabricated.`
              : `Firebase owner session is not active (${offers.length} local offer${offers.length === 1 ? '' : 's'} shown). Server-side redirect tracking (/go/{offerId}) is not configured yet, so no live click data is fabricated.`}
          </span>
          <button
            type="button"
            onClick={() => setShowSyncNotice(false)}
            aria-label="Dismiss click sync status"
            className="text-xs font-semibold text-[#34D399] hover:underline shrink-0 cursor-pointer inline-flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Dismiss</span>
          </button>
        </div>
      )}

      <div className="fintech-card overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-slate-600">
            Offer Tracking Paths ({offers.length}){isLoading ? ' · Loading from Firestore...' : ''}
          </p>
          <span className="text-[11px] font-medium text-slate-500">
            Live Endpoint: Not Configured
          </span>
        </div>

        <div className="overflow-x-auto">
          {offers.length === 0 && !isLoading ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No affiliate offers found in your {dbStatus.canPersistToCloud ? 'Firestore affiliateOffers collection' : 'local catalog'}. Add an offer in Manage Affiliate Offers to inspect its prepared tracking path.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] uppercase tracking-wider font-semibold text-slate-500">
                  <th className="py-3 px-6">Offer Provider</th>
                  <th className="py-3 px-4">Destination URL</th>
                  <th className="py-3 px-4">Demo Clicks</th>
                  <th className="py-3 px-4">Real Clicks</th>
                  <th className="py-3 px-6 text-right">Prepared Tracking Path</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {offers.map((offer, idx) => {
                  const safeUrl = sanitizeExternalUrl(offer.affiliateUrl);
                  const prepared = buildAffiliateTrackingPath(
                    offer.id,
                    offer.categorySlug,
                    offer.affiliateUrl
                  );
                  const realCount = realClicksByOffer[offer.id] ?? 0;
                  const demoSeedRecordCount = demoClicksByOffer[offer.id] ?? 0;
                  const demoDisplayCount = offer.isDemoSeed
                    ? demoSeedRecordCount > 0
                      ? demoSeedRecordCount
                      : (idx + 2) * 75
                    : 0;

                  return (
                    <tr key={offer.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-6">
                        <div className="font-medium text-[#10243A]">{offer.providerName}</div>
                        <div className="text-xs text-slate-500">
                          {offer.productName} ·{' '}
                          <span className={offer.status === 'Active' ? 'text-[#059669]' : 'text-slate-500'}>
                            {offer.status}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-600 truncate max-w-[220px]">
                        {safeUrl || 'Invalid URL'}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs tabular-nums">
                        {offer.isDemoSeed ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                            {demoDisplayCount} (Demo)
                          </span>
                        ) : (
                          <span className="text-slate-400">0 (Owner Offer)</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs tabular-nums">
                        {realCount > 0 ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#059669]/10 text-[#059669] font-semibold">
                            {realCount} (Firestore)
                          </span>
                        ) : (
                          <span className="text-slate-500">0 (Endpoint Not Set)</span>
                        )}
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <code className="hidden md:inline-block px-2 py-1 rounded bg-slate-100 text-[11px] font-mono text-slate-700 max-w-[230px] truncate">
                            {prepared.relativePath}
                          </code>
                          <button
                            type="button"
                            disabled={!prepared.valid}
                            onClick={() => void handleCopyPath(offer)}
                            title={
                              prepared.valid
                                ? `Copy ${prepared.relativePath}`
                                : prepared.reason
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:border-[#059669] disabled:opacity-50 text-xs font-semibold text-[#10243A] cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5 text-[#059669]" aria-hidden="true" />
                            <span>{copiedId === offer.id ? 'Copied' : 'Copy Path'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

/* 7. Conversion Tracking */
interface ConversionTrackingSectionProps {
  conversions: ConversionDoc[];
  commissions: CommissionDoc[];
  affiliateClicks: AffiliateClickDoc[];
  dbStatus: DatabaseRuntimeStatus;
  isLoading: boolean;
  dbError: string | null;
  onRefreshConversions: () => Promise<void>;
}

function formatCommissionLabel(commission: CommissionDoc | undefined): string {
  if (!commission) return 'Not recorded';
  const dollars = (commission.amountCents / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: commission.currency || 'USD',
  });
  return `${dollars} (${commission.payoutStatus})`;
}

export function ConversionTrackingSection({
  conversions,
  commissions,
  affiliateClicks,
  dbStatus,
  isLoading,
  dbError,
  onRefreshConversions,
}: ConversionTrackingSectionProps) {
  const [statusFilter, setStatusFilter] = useState<'All' | 'Approved' | 'Pending' | 'Declined'>(
    'All'
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showRefreshNotice, setShowRefreshNotice] = useState(false);

  const realConversions = conversions.filter((row) => !row.isDemoSeed);
  const firestoreDemoConversions = conversions.filter((row) => row.isDemoSeed);

  const realClicksByOffer = affiliateClicks.reduce<Record<string, number>>((acc, click) => {
    if (!click.isDemoSeed) {
      acc[click.offerId] = (acc[click.offerId] ?? 0) + 1;
    }
    return acc;
  }, {});
  const totalRealClicks = affiliateClicks.filter((click) => !click.isDemoSeed).length;

  const realCommissionsByConversionId = commissions.reduce<Record<string, CommissionDoc>>(
    (acc, commission) => {
      if (!commission.isDemoSeed && commission.conversionId) {
        acc[commission.conversionId] = commission;
      }
      return acc;
    },
    {}
  );

  const filteredRealConversions =
    statusFilter === 'All'
      ? realConversions
      : realConversions.filter((row) => row.status === statusFilter);

  const demoRows = [
    ...DEMO_CONVERSIONS,
    ...firestoreDemoConversions
      .filter((fsRow) => !DEMO_CONVERSIONS.some((demo) => demo.id === fsRow.id))
      .map((fsRow) => ({
        id: fsRow.id,
        date: fsRow.eventDate || fsRow.updatedAt,
        offerName: fsRow.offerName,
        category: fsRow.category,
        status: fsRow.status,
        sampleCommission: '$0.00 (Demo Seed)',
      })),
  ];

  const filteredDemoRows =
    statusFilter === 'All'
      ? demoRows
      : demoRows.filter((row) => row.status === statusFilter);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await onRefreshConversions();
    setIsRefreshing(false);
    setShowRefreshNotice(true);
  };

  return (
    <div className="space-y-6">
      <div className="fintech-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3 text-xs sm:text-sm text-slate-600">
          <Info className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p>
              {dbStatus.canPersistToCloud
                ? `Loaded ${realConversions.length} recorded conversion${realConversions.length === 1 ? '' : 's'} from Firestore conversions and ${totalRealClicks} real click${totalRealClicks === 1 ? '' : 's'} from affiliateClicks.`
                : 'Showing local demo view. Sign in with your verified owner Firebase account to read your owner-only Firestore conversions and affiliateClicks records.'}
            </p>
            <p className="text-xs text-slate-500">
              Real affiliate postback webhooks require a dedicated server-side endpoint and are not connected yet. Demo conversion samples below are strictly separated and never converted or approved automatically.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start lg:self-center shrink-0">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            {(['All', 'Approved', 'Pending', 'Declined'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  statusFilter === status
                    ? 'bg-white text-[#10243A] shadow-xs'
                    : 'text-slate-600 hover:text-[#10243A]'
                }`}
              >
                {status}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={isRefreshing || isLoading}
            onClick={() => void handleRefresh()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 hover:border-[#10243A] disabled:opacity-60 text-xs font-semibold text-[#10243A] whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isRefreshing ? 'Refreshing...' : 'Refresh Records'}</span>
          </button>
        </div>
      </div>

      {dbError && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-800"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{dbError}</span>
        </div>
      )}

      {showRefreshNotice && (
        <div
          role="status"
          className="bg-[#10243A] text-white rounded-xl px-5 py-3.5 text-xs sm:text-sm flex items-start justify-between gap-4"
        >
          <span>
            {dbStatus.canPersistToCloud
              ? `Checked Firestore (${realConversions.length} real conversion record${realConversions.length === 1 ? '' : 's'} in conversions, ${totalRealClicks} real click${totalRealClicks === 1 ? '' : 's'} in affiliateClicks). Real affiliate postback webhooks require a server-side endpoint and are not connected yet, so no fake conversions or commissions are generated.`
              : 'Firebase owner session is not active (0 real Firestore conversions loaded). Real affiliate postback webhooks require a server-side endpoint and are not connected yet.'}
          </span>
          <button
            type="button"
            onClick={() => setShowRefreshNotice(false)}
            aria-label="Dismiss conversion refresh notice"
            className="text-xs font-semibold text-[#34D399] hover:underline shrink-0 cursor-pointer inline-flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Dismiss</span>
          </button>
        </div>
      )}

      {/* Recorded Firestore Conversion Events */}
      <div className="fintech-card overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-xs sm:text-sm font-bold text-[#10243A]">
              Recorded Conversion Events ({filteredRealConversions.length}
              {statusFilter !== 'All' ? ` of ${realConversions.length}` : ''})
            </h2>
            {isLoading && (
              <span className="text-xs text-slate-500">· Loading from Firestore...</span>
            )}
          </div>
          <span className="text-[11px] font-medium text-slate-500">
            Postback Webhook Endpoint: Not Connected Yet
          </span>
        </div>

        <div className="overflow-x-auto">
          {isLoading && realConversions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Loading conversion records from Firestore...
            </div>
          ) : realConversions.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-[#10243A]">
                No real conversion records found in Firestore
              </p>
              <p className="text-xs sm:text-sm text-slate-600 max-w-2xl mx-auto">
                {dbStatus.canPersistToCloud
                  ? `Your owner-only Firestore conversions collection currently has 0 real conversion events (${totalRealClicks} real click${totalRealClicks === 1 ? '' : 's'} logged in affiliateClicks).`
                  : 'Sign in with your verified owner Firebase account to check Firestore conversions.'}{' '}
                Real affiliate postback webhooks require a server-side endpoint and are not connected yet—no conversions, commissions, or earnings are fabricated.
              </p>
            </div>
          ) : filteredRealConversions.length === 0 && !isLoading ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No recorded Firestore conversion events have status &ldquo;{statusFilter}&rdquo;.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] uppercase tracking-wider font-semibold text-slate-500">
                  <th className="py-3 px-6">Event ID</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Offer</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Commission</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRealConversions.map((row) => {
                  const matchedCommission = realCommissionsByConversionId[row.id];
                  const offerClickCount = realClicksByOffer[row.offerId] ?? 0;

                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-6 font-mono text-xs text-[#10243A]">
                        <div>{row.id}</div>
                        <div className="text-[11px] font-sans text-slate-500">
                          Firestore Record
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-600 tabular-nums">
                        {row.eventDate || row.updatedAt}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-[#10243A]">{row.offerName}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          Offer: {row.offerId}
                          {offerClickCount > 0
                            ? ` · ${offerClickCount} click${offerClickCount === 1 ? '' : 's'}`
                            : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">{row.category}</td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`text-xs font-semibold ${
                            row.status === 'Approved'
                              ? 'text-[#059669]'
                              : row.status === 'Pending'
                              ? 'text-amber-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-right font-mono text-xs tabular-nums">
                        {matchedCommission ? (
                          <span className="font-semibold text-[#10243A]">
                            {formatCommissionLabel(matchedCommission)}
                          </span>
                        ) : (
                          <span className="font-sans text-slate-500">Not recorded</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Clearly Separated Demo Conversion Examples */}
      <div className="fintech-card overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-200 bg-amber-50/60 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs sm:text-sm font-bold text-[#10243A]">
              Demo Conversion Events ({filteredDemoRows.length})
            </h2>
            <p className="text-xs text-slate-600">
              Illustrative sample examples only — not real conversions, commissions, or webhook events.
            </p>
          </div>
          <span className="inline-flex items-center px-2.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-semibold">
            Demo Sample Data Only
          </span>
        </div>

        <div className="overflow-x-auto">
          {filteredDemoRows.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">
              No demo conversion samples match status &ldquo;{statusFilter}&rdquo;.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] uppercase tracking-wider font-semibold text-slate-500">
                  <th className="py-3 px-6">Event ID</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Offer (Demo)</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Sample Commission</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDemoRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-6 font-mono text-xs text-[#10243A]">{row.id}</td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-600 tabular-nums">
                      {row.date}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-[#10243A]">{row.offerName}</td>
                    <td className="py-3.5 px-4 text-slate-600">{row.category}</td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`text-xs font-semibold ${
                          row.status === 'Approved'
                            ? 'text-[#059669]'
                            : row.status === 'Pending'
                            ? 'text-amber-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-6 text-right font-mono text-xs font-semibold text-slate-600 tabular-nums">
                      {row.sampleCommission}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

/* 8. Commission Reports */
interface CommissionReportsSectionProps {
  commissions: CommissionDoc[];
  conversions: ConversionDoc[];
  affiliateClicks: AffiliateClickDoc[];
  dbStatus: DatabaseRuntimeStatus;
  isLoading: boolean;
  dbError: string | null;
  onRefreshReports: () => Promise<void>;
}

function triggerCsvDownload(csv: string, filename: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function CommissionReportsSection({
  commissions,
  conversions,
  affiliateClicks,
  dbStatus,
  isLoading,
  dbError,
  onRefreshReports,
}: CommissionReportsSectionProps) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [noticeKind, setNoticeKind] = useState<'refresh' | 'demo-csv' | 'real-csv' | null>(null);

  const summary = buildCommissionReportSummary({
    commissions,
    conversions,
    affiliateClicks,
  });

  const conversionById = new Map<string, ConversionDoc>(
    summary.genuineConversions.map((conv) => [conv.id, conv])
  );
  const approvedConversionsCount = summary.genuineConversions.filter(
    (c) => c.status === 'Approved'
  ).length;

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await onRefreshReports();
    setIsRefreshing(false);
    setNoticeKind('refresh');
  };

  const handleDownloadDemoCsv = () => {
    const headers = ['Month,DemoClicks,DemoConversions,SampleCommissionUSD'];
    const rows = DEMO_WEEKLY_PERFORMANCE.map(
      (p) => `${p.label},${p.clicks},${p.conversions},${p.sampleCommissionValue}`
    );
    triggerCsvDownload(
      [...headers, ...rows].join('\n'),
      'affiliate-income-autopilot-demo-report.csv'
    );
    setNoticeKind('demo-csv');
  };

  const handleDownloadRealCsv = () => {
    if (summary.genuineCommissions.length === 0) return;
    const csv = buildRealCommissionsCsv(commissions, conversions);
    triggerCsvDownload(csv, 'affiliate-income-autopilot-real-commissions.csv');
    setNoticeKind('real-csv');
  };

  return (
    <div className="space-y-6">
      {/* Real Owner Firestore Commission & Traffic Controls */}
      <div className="fintech-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3 text-xs sm:text-sm text-slate-600">
          <Info className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p>
              {dbStatus.canPersistToCloud
                ? `Connected to your owner-only Firestore collections (${summary.genuineCommissions.length} commission${summary.genuineCommissions.length === 1 ? '' : 's'}, ${summary.genuineConversions.length} conversion${summary.genuineConversions.length === 1 ? '' : 's'}, ${summary.genuineClicks.length} click${summary.genuineClicks.length === 1 ? '' : 's'}).`
                : 'Showing local view. Sign in with your verified owner Firebase account to calculate live totals from Firestore commissions, conversions, and affiliateClicks.'}
            </p>
            <p className="text-xs text-slate-500">
              Pending and Paid totals below are calculated strictly from genuine non-demo Firestore records. Demo sample charts and CSVs are kept completely separate.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-center shrink-0">
          <button
            type="button"
            disabled={isRefreshing || isLoading}
            onClick={() => void handleRefresh()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 hover:border-[#10243A] disabled:opacity-60 text-xs font-semibold text-[#10243A] whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isRefreshing ? 'Refreshing...' : 'Refresh Reports'}</span>
          </button>

          <button
            type="button"
            disabled={summary.genuineCommissions.length === 0 || isLoading}
            onClick={handleDownloadRealCsv}
            title={
              summary.genuineCommissions.length === 0
                ? 'No real Firestore commission records exist to export yet'
                : 'Export genuine Firestore commission records to CSV'
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#10243A] hover:bg-[#16324F] disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export Real CSV</span>
          </button>
        </div>
      </div>

      {dbError && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-800"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{dbError}</span>
        </div>
      )}

      {noticeKind && (
        <div
          role="status"
          className="bg-[#10243A] text-white rounded-xl px-5 py-3.5 text-xs sm:text-sm flex items-start justify-between gap-4"
        >
          <span>
            {noticeKind === 'demo-csv'
              ? 'Exported Demo CSV (affiliate-income-autopilot-demo-report.csv) containing illustrative sample figures only.'
              : noticeKind === 'real-csv'
              ? `Exported ${summary.genuineCommissions.length} recorded Firestore commission record${summary.genuineCommissions.length === 1 ? '' : 's'} to affiliate-income-autopilot-real-commissions.csv.`
              : dbStatus.canPersistToCloud
              ? `Refreshed owner Firestore collections (${summary.genuineCommissions.length} commission record${summary.genuineCommissions.length === 1 ? '' : 's'}, ${summary.genuineConversions.length} conversion${summary.genuineConversions.length === 1 ? '' : 's'}, ${summary.genuineClicks.length} click${summary.genuineClicks.length === 1 ? '' : 's'}). No demo figures are included in real totals.`
              : 'Firebase owner session is not active (0 real Firestore records loaded). Demo figures below are illustrative samples only.'}
          </span>
          <button
            type="button"
            onClick={() => setNoticeKind(null)}
            aria-label="Dismiss commission report notice"
            className="text-xs font-semibold text-[#34D399] hover:underline shrink-0 cursor-pointer inline-flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Dismiss</span>
          </button>
        </div>
      )}

      {/* Real Recorded Financial Totals (Strict Non-Demo Aggregation) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="fintech-card p-5 space-y-1.5">
          <p className="text-xs font-semibold text-slate-500">Pending Commissions (Real)</p>
          <p className="font-display text-2xl font-bold text-[#10243A] tabular-nums">
            {formatUsdCents(summary.pendingCents)}
          </p>
          <p className="text-xs text-slate-500">
            {summary.pendingCount} pending record{summary.pendingCount === 1 ? '' : 's'} in Firestore
          </p>
        </div>

        <div className="fintech-card p-5 space-y-1.5">
          <p className="text-xs font-semibold text-slate-500">Paid Commissions (Real)</p>
          <p className="font-display text-2xl font-bold text-[#059669] tabular-nums">
            {formatUsdCents(summary.paidCents)}
          </p>
          <p className="text-xs text-slate-500">
            {summary.paidCount} paid record{summary.paidCount === 1 ? '' : 's'} in Firestore
          </p>
        </div>

        <div className="fintech-card p-5 space-y-1.5">
          <p className="text-xs font-semibold text-slate-500">Recorded Clicks (Real)</p>
          <p className="font-display text-2xl font-bold text-[#10243A] tabular-nums">
            {summary.genuineClicks.length.toLocaleString('en-US')}
          </p>
          <p className="text-xs text-slate-500">Non-demo records in affiliateClicks</p>
        </div>

        <div className="fintech-card p-5 space-y-1.5">
          <p className="text-xs font-semibold text-slate-500">Recorded Conversions (Real)</p>
          <p className="font-display text-2xl font-bold text-[#10243A] tabular-nums">
            {summary.genuineConversions.length.toLocaleString('en-US')}
          </p>
          <p className="text-xs text-slate-500">
            {approvedConversionsCount} approved · {summary.reversedCount} reversed commission
            {summary.reversedCount === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      {/* Real Monthly Breakdown (Shown Only When Reliable Dates & Records Exist) */}
      <div className="fintech-card overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs sm:text-sm font-bold text-[#10243A]">
              Monthly Recorded Clicks, Conversions &amp; Commissions (Real Firestore Data)
            </h2>
            <p className="text-xs text-slate-500">
              Aggregated strictly from genuine non-demo Firestore records with valid YYYY-MM dates.
            </p>
          </div>
          {summary.unattributedDateRecordsCount > 0 && (
            <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded">
              {summary.unattributedDateRecordsCount} record
              {summary.unattributedDateRecordsCount === 1 ? '' : 's'} omitted (missing reliable date)
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          {isLoading &&
          summary.monthlyRows.length === 0 &&
          summary.genuineCommissions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Loading monthly Firestore records...
            </div>
          ) : summary.monthlyRows.length === 0 ? (
            <div className="p-8 text-center space-y-1.5">
              <p className="text-sm font-semibold text-[#10243A]">
                No real monthly clicks, conversions, or commissions recorded yet
              </p>
              <p className="text-xs sm:text-sm text-slate-600 max-w-2xl mx-auto">
                Real monthly reporting populates only when genuine non-demo records with reliable dates exist in Firestore affiliateClicks, conversions, or commissions.
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] uppercase tracking-wider font-semibold text-slate-500">
                  <th className="py-3 px-6">Month</th>
                  <th className="py-3 px-4">Real Clicks</th>
                  <th className="py-3 px-4">Real Conversions</th>
                  <th className="py-3 px-4">Pending (Real)</th>
                  <th className="py-3 px-6 text-right">Paid (Real)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.monthlyRows.map((row) => (
                  <tr key={row.monthKey} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-6 font-mono text-xs font-semibold text-[#10243A]">
                      {row.monthKey}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-700 tabular-nums">
                      {row.clicks.toLocaleString('en-US')}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-700 tabular-nums">
                      {row.conversions.toLocaleString('en-US')}
                      {row.approvedConversions > 0
                        ? ` (${row.approvedConversions} approved)`
                        : ''}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-amber-800 tabular-nums">
                      {formatUsdCents(row.pendingCents)}
                    </td>
                    <td className="py-3.5 px-6 text-right font-mono text-xs font-semibold text-[#059669] tabular-nums">
                      {formatUsdCents(row.paidCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Real Commission Records Table */}
      <div className="fintech-card overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs sm:text-sm font-bold text-[#10243A]">
            Recorded Commission Ledger ({summary.genuineCommissions.length})
          </h2>
          <span className="text-[11px] font-medium text-slate-500">
            Source: Owner-only Firestore commissions collection
          </span>
        </div>

        <div className="overflow-x-auto">
          {isLoading && summary.genuineCommissions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Loading Firestore commission records...
            </div>
          ) : summary.genuineCommissions.length === 0 ? (
            <div className="p-8 text-center space-y-1.5">
              <p className="text-sm font-semibold text-[#10243A]">
                No real commission records found in Firestore
              </p>
              <p className="text-xs sm:text-sm text-slate-600 max-w-2xl mx-auto">
                Your owner-only Firestore commissions collection currently contains 0 real payout entries. No earnings or payout statuses are fabricated.
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] uppercase tracking-wider font-semibold text-slate-500">
                  <th className="py-3 px-6">Commission ID</th>
                  <th className="py-3 px-4">Period</th>
                  <th className="py-3 px-4">Linked Conversion / Offer</th>
                  <th className="py-3 px-4">Payout Status</th>
                  <th className="py-3 px-6 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.genuineCommissions.map((comm) => {
                  const linkedConv = conversionById.get(comm.conversionId);
                  return (
                    <tr key={comm.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-6 font-mono text-xs text-[#10243A]">
                        <div>{comm.id}</div>
                        {comm.updatedAt && (
                          <div className="text-[11px] text-slate-500">
                            Updated {comm.updatedAt}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-600">
                        {comm.periodLabel || '—'}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-[#10243A]">
                          {linkedConv ? linkedConv.offerName : `Conversion ${comm.conversionId}`}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {linkedConv
                            ? `${comm.conversionId} · ${linkedConv.category}`
                            : comm.conversionId}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`text-xs font-semibold ${
                            comm.payoutStatus === 'Paid'
                              ? 'text-[#059669]'
                              : comm.payoutStatus === 'Pending'
                              ? 'text-amber-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {comm.payoutStatus}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-right font-mono text-xs font-semibold text-[#10243A] tabular-nums">
                        {formatUsdCents(comm.amountCents)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Clearly Separated Demo Financial Summary & Chart */}
      <div className="fintech-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 text-xs sm:text-sm text-slate-600">
          <Info className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-[#10243A]">
                Demo Financial Summary (Illustrative Only)
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-semibold">
                Demo Sample Data Only
              </span>
            </div>
            <p>
              Pending ({DEMO_OVERVIEW_METRICS.pendingCommissionsLabel}) and Paid ({DEMO_OVERVIEW_METRICS.paidCommissionsLabel}) figures in this demo preview are static placeholders and are never counted as real income or real traffic.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDownloadDemoCsv}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>Export Demo CSV</span>
        </button>
      </div>

      <DemoPerformanceChart data={DEMO_WEEKLY_PERFORMANCE} />
    </div>
  );
}

/* 9. Automation Center */
interface AutomationCenterProps {
  rules: AutomationRule[];
  offers: ManagedOffer[];
  onSaveRules: (rules: AutomationRule[]) => void;
}

export function AutomationCenterSection({
  rules,
  offers,
  onSaveRules,
}: AutomationCenterProps) {
  const [auditResult, setAuditResult] = useState<string | null>(null);

  const toggleRule = (id: string) => {
    onSaveRules(
      rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r))
    );
  };

  const runLocalAudit = () => {
    const inactiveCount = offers.filter((o) => o.status === 'Inactive').length;
    const exampleUrlCount = offers.filter((o) => o.affiliateUrl.includes('example.com')).length;
    setAuditResult(
      `Local Offer Audit Complete: Scanned ${offers.length} offers — ${inactiveCount} inactive, ${exampleUrlCount} using sample placeholder example.com URLs.`
    );
  };

  return (
    <div className="space-y-6">
      <div className="fintech-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 text-xs sm:text-sm text-slate-600">
          <Info className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            Run client-side quality audits on your local offer catalog. External scheduled cron jobs require a backend worker in future stages.
          </p>
        </div>
        <button
          type="button"
          onClick={runLocalAudit}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
        >
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Run Local Offer Audit</span>
        </button>
      </div>

      {auditResult && (
        <div
          role="status"
          className="bg-[#059669]/[0.08] border border-[#059669]/30 rounded-xl px-5 py-3.5 text-xs sm:text-sm text-[#10243A] flex items-center gap-2.5 font-medium"
        >
          <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" aria-hidden="true" />
          <span>{auditResult}</span>
        </div>
      )}

      <div className="fintech-card divide-y divide-slate-100">
        {rules.map((rule) => (
          <div
            key={rule.id}
            className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="space-y-1">
              <p className="font-display text-sm font-bold text-[#10243A]">{rule.name}</p>
              <p className="text-xs text-slate-600">{rule.description}</p>
              <p className="text-xs font-mono text-slate-500">Status: {rule.lastRunLabel}</p>
            </div>

            <button
              type="button"
              onClick={() => toggleRule(rule.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 ${
                rule.enabled
                  ? 'bg-[#059669] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {rule.enabled ? 'Enabled (Local)' : 'Disabled'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* 10. Settings */
interface OwnerSettingsProps {
  session: DemoOwnerSession;
  offers: ManagedOffer[];
  dbStatus: DatabaseRuntimeStatus;
  securitySettings: AdminAutoLogoutSettings;
  isLoadingSecuritySettings: boolean;
  securitySettingsError: string | null;
  onSaveSecuritySettings: (
    next: AdminAutoLogoutSettings
  ) => Promise<{ ok: boolean; settings?: AdminAutoLogoutSettings; error?: string }>;
  activeSessions: PublicAdminSessionView[];
  recentSecurityEvents: AdminSecurityEvent[];
  isLoadingSessions: boolean;
  sessionsError: string | null;
  revokingSessionId: string | null;
  isRevokingAllOtherSessions: boolean;
  onRefreshSessions: () => Promise<void>;
  onRevokeSession: (sessionId: string) => Promise<{ ok: boolean; error?: string }>;
  onRevokeAllOtherSessions: () => Promise<{ ok: boolean; revokedCount?: number; error?: string }>;
  onResetAllData: () => void;
}

const TIMEOUT_PRESET_MINUTES = [1, 5, 10, 15, 30, 60] as const;

export function OwnerSettingsSection({
  session,
  offers,
  dbStatus,
  securitySettings,
  isLoadingSecuritySettings,
  securitySettingsError,
  onSaveSecuritySettings,
  activeSessions,
  recentSecurityEvents,
  isLoadingSessions,
  sessionsError,
  revokingSessionId,
  isRevokingAllOtherSessions,
  onRefreshSessions,
  onRevokeSession,
  onRevokeAllOtherSessions,
  onResetAllData,
}: OwnerSettingsProps) {
  const [resetDone, setResetDone] = useState(false);
  const [connectionCheckResult, setConnectionCheckResult] = useState<string | null>(null);
  const [checkingConnection, setCheckingConnection] = useState(false);
  const [verificationStatusText, setVerificationStatusText] = useState<string | null>(null);
  const [isCheckingVerification, setIsCheckingVerification] = useState(false);
  const [showSendVerifyBtn, setShowSendVerifyBtn] = useState(false);

  const [draftAutoLogoutEnabled, setDraftAutoLogoutEnabled] = useState<boolean>(
    securitySettings.autoLogoutEnabled
  );
  const [draftTimeoutInput, setDraftTimeoutInput] = useState<string>(
    String(securitySettings.inactivityTimeoutMinutes)
  );
  const [draftWarningInput, setDraftWarningInput] = useState<string>(
    String(securitySettings.warningBeforeLogoutSeconds)
  );
  const [isSavingSecurity, setIsSavingSecurity] = useState(false);
  const [securitySaveNotice, setSecuritySaveNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setDraftAutoLogoutEnabled(securitySettings.autoLogoutEnabled);
    setDraftTimeoutInput(String(securitySettings.inactivityTimeoutMinutes));
    setDraftWarningInput(String(securitySettings.warningBeforeLogoutSeconds));
  }, [
    securitySettings.autoLogoutEnabled,
    securitySettings.inactivityTimeoutMinutes,
    securitySettings.warningBeforeLogoutSeconds,
  ]);

  const parsedDraftTimeout = Number(draftTimeoutInput.trim());
  const parsedDraftWarning = Number(draftWarningInput.trim());
  const draftValidation = validateAdminAutoLogoutInput({
    autoLogoutEnabled: draftAutoLogoutEnabled,
    inactivityTimeoutMinutes:
      draftTimeoutInput.trim() === '' ? Number.NaN : parsedDraftTimeout,
    warningBeforeLogoutSeconds:
      draftWarningInput.trim() === '' ? Number.NaN : parsedDraftWarning,
  });
  const maxWarningForDraft = getMaxAllowedWarningSeconds(
    Number.isFinite(parsedDraftTimeout)
      ? parsedDraftTimeout
      : DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS.inactivityTimeoutMinutes
  );
  const presetValue = TIMEOUT_PRESET_MINUTES.includes(
    parsedDraftTimeout as (typeof TIMEOUT_PRESET_MINUTES)[number]
  )
    ? String(parsedDraftTimeout)
    : 'custom';
  const hasUnsavedSecurityChanges =
    draftAutoLogoutEnabled !== securitySettings.autoLogoutEnabled ||
    parsedDraftTimeout !== securitySettings.inactivityTimeoutMinutes ||
    parsedDraftWarning !== securitySettings.warningBeforeLogoutSeconds;

  const handleSaveSecuritySubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSavingSecurity) return;
    setSecuritySaveNotice(null);

    if (!draftValidation.ok || !draftValidation.settings) {
      setSecuritySaveNotice({
        type: 'error',
        text: draftValidation.error || 'Please fix the invalid security values before saving.',
      });
      return;
    }

    setIsSavingSecurity(true);
    try {
      const result = await onSaveSecuritySettings(draftValidation.settings);
      if (!result.ok) {
        setSecuritySaveNotice({
          type: 'error',
          text: result.error || 'Unable to save security settings.',
        });
        return;
      }
      setSecuritySaveNotice({
        type: 'success',
        text: result.settings?.autoLogoutEnabled
          ? `Security settings saved and applied immediately: auto-logout after ${result.settings.inactivityTimeoutMinutes} minute(s) with ${result.settings.warningBeforeLogoutSeconds}s countdown warning.`
          : 'Security settings saved and applied immediately: automatic inactivity logout is now disabled.',
      });
    } finally {
      setIsSavingSecurity(false);
    }
  };

  const handleRefreshAccountVerification = async () => {
    if (session.authMode !== 'firebase') {
      setVerificationStatusText(
        'Currently in local Demo Mode (Firebase Auth not active). Sign in with Firebase Authentication to check live emailVerified state.'
      );
      return;
    }
    setIsCheckingVerification(true);
    const res = await refreshSignedInOwnerVerification();
    setIsCheckingVerification(false);
    if (res.verificationPending) {
      setShowSendVerifyBtn(true);
      setVerificationStatusText(res.verificationPending.message);
      return;
    }
    setShowSendVerifyBtn(false);
    setVerificationStatusText(
      res.verificationMessage || res.error || 'Checked Firebase Authentication status.'
    );
  };

  const handleSendVerification = async () => {
    setIsCheckingVerification(true);
    const res = await sendOwnerVerificationEmail();
    setIsCheckingVerification(false);
    setVerificationStatusText(res.message);
  };

  const handleTestConnection = async () => {
    setCheckingConnection(true);
    const result = await testFirestoreConnection();
    setCheckingConnection(false);
    if (result.ok) {
      setConnectionCheckResult('Firestore server connection verified.');
    } else {
      setConnectionCheckResult(
        result.error || 'Firebase credentials are not configured yet. Staying in Demo Mode.'
      );
    }
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      storageMode: dbStatus.mode,
      note: 'Affiliate Income Autopilot workspace export',
      offers,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'affiliate-income-autopilot-local-backup.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Settings -> Security: Configurable Automatic Inactivity Logout */}
      <section
        id="admin-security-settings"
        aria-labelledby="admin-security-heading"
        className="fintech-card p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
              <Lock className="w-4 h-4 text-[#059669]" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="admin-security-heading"
                className="font-display text-base font-bold text-[#10243A]"
              >
                Security — Automatic Inactivity Logout
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                Automatically sign out inactive Admin Console sessions across open tabs after a configurable idle period.
              </p>
            </div>
          </div>

          <div
            data-testid="active-auto-logout-summary"
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-[#10243A] shrink-0"
          >
            <Clock className="w-3.5 h-3.5 text-[#059669] shrink-0" aria-hidden="true" />
            <span>
              Active:{' '}
              {isLoadingSecuritySettings
                ? 'Loading policy...'
                : formatActiveAutoLogoutSummary(securitySettings)}
            </span>
          </div>
        </div>

        {securitySettingsError && (
          <div
            role="alert"
            className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs font-medium text-amber-800 flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{securitySettingsError} Safe defaults remain active.</span>
          </div>
        )}

        <form onSubmit={handleSaveSecuritySubmit} noValidate className="space-y-5">
          {/* Enable / Disable Toggle */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <label
                htmlFor="security-auto-logout-enabled"
                className="text-sm font-bold text-[#10243A] cursor-pointer"
              >
                Enable Automatic Logout
              </label>
              <p className="text-xs text-slate-600">
                When enabled, mouse, keyboard, scrolling, and touch activity reset the timer; background polling never extends idle sessions.
              </p>
            </div>

            <label className="inline-flex items-center gap-2.5 shrink-0 cursor-pointer select-none">
              <input
                id="security-auto-logout-enabled"
                type="checkbox"
                checked={draftAutoLogoutEnabled}
                disabled={isSavingSecurity}
                onChange={(e) => {
                  setDraftAutoLogoutEnabled(e.target.checked);
                  if (securitySaveNotice) setSecuritySaveNotice(null);
                }}
                className="w-4 h-4 rounded accent-[#10B981] cursor-pointer"
              />
              <span className="text-xs font-semibold text-[#10243A]">
                {draftAutoLogoutEnabled ? 'Enabled' : 'Disabled'}
              </span>
            </label>
          </div>

          {!draftAutoLogoutEnabled && (
            <div
              role="status"
              className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs font-medium text-amber-900 flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
              <span>
                Disabling automatic logout keeps your authenticated Admin Console active until you manually sign out or close your session. Save settings to apply this change.
              </span>
            </div>
          )}

          {/* Timeout + Warning Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label
                htmlFor="security-inactivity-minutes"
                className="block text-xs font-bold text-[#10243A]"
              >
                Inactivity Timeout ({MIN_INACTIVITY_TIMEOUT_MINUTES}–{MAX_INACTIVITY_TIMEOUT_MINUTES} minutes)
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  aria-label="Inactivity timeout presets"
                  value={presetValue}
                  disabled={isSavingSecurity}
                  onChange={(e) => {
                    if (e.target.value !== 'custom') {
                      setDraftTimeoutInput(e.target.value);
                      if (securitySaveNotice) setSecuritySaveNotice(null);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm font-medium"
                >
                  <option value="1">1 minute (Minimum)</option>
                  <option value="5">5 minutes (Default)</option>
                  <option value="10">10 minutes</option>
                  <option value="15">15 minutes</option>
                  <option value="30">30 minutes</option>
                  <option value="60">60 minutes (Maximum)</option>
                  <option value="custom">Custom value</option>
                </select>

                <input
                  id="security-inactivity-minutes"
                  type="number"
                  min={MIN_INACTIVITY_TIMEOUT_MINUTES}
                  max={MAX_INACTIVITY_TIMEOUT_MINUTES}
                  step={1}
                  disabled={isSavingSecurity}
                  value={draftTimeoutInput}
                  onChange={(e) => {
                    setDraftTimeoutInput(e.target.value);
                    if (securitySaveNotice) setSecuritySaveNotice(null);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm font-mono tabular-nums"
                />
              </div>

              <p className="text-[11px] text-slate-500">
                Default: {DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS.inactivityTimeoutMinutes} minutes. Allowed: {MIN_INACTIVITY_TIMEOUT_MINUTES} to {MAX_INACTIVITY_TIMEOUT_MINUTES} minutes.
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="security-warning-seconds"
                className="block text-xs font-bold text-[#10243A]"
              >
                Warning Before Logout ({MIN_WARNING_SECONDS}–{maxWarningForDraft} seconds)
              </label>

              <input
                id="security-warning-seconds"
                type="number"
                min={MIN_WARNING_SECONDS}
                max={MAX_WARNING_SECONDS}
                step={1}
                disabled={isSavingSecurity}
                value={draftWarningInput}
                onChange={(e) => {
                  setDraftWarningInput(e.target.value);
                  if (securitySaveNotice) setSecuritySaveNotice(null);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm font-mono tabular-nums"
              />

              <p className="text-[11px] text-slate-500">
                Default: {DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS.warningBeforeLogoutSeconds}s. Must stay between {MIN_WARNING_SECONDS}s and {MAX_WARNING_SECONDS}s, and strictly shorter than the inactivity timeout.
              </p>
            </div>
          </div>

          {!draftValidation.ok && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-700 flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{draftValidation.error}</span>
            </div>
          )}

          {securitySaveNotice && (
            <div
              role={securitySaveNotice.type === 'error' ? 'alert' : 'status'}
              className={`rounded-xl border px-4 py-3 text-xs font-semibold flex items-start gap-2 ${
                securitySaveNotice.type === 'success'
                  ? 'bg-[#059669]/[0.08] border-[#059669]/30 text-[#10243A]'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {securitySaveNotice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <span>{securitySaveNotice.text}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <ShieldCheck className="w-4 h-4 text-[#059669] shrink-0" aria-hidden="true" />
              <span>
                Currently active timeout:{' '}
                <strong className="text-[#10243A]">
                  {formatActiveAutoLogoutSummary(securitySettings)}
                </strong>
                {hasUnsavedSecurityChanges && ' (unsaved changes in form)'}
              </span>
            </div>

            <button
              type="submit"
              disabled={isSavingSecurity}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer shadow-xs"
            >
              <span>{isSavingSecurity ? 'Saving Settings...' : 'Save Settings'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Settings -> Security -> Active Sessions */}
      <AdminActiveSessionsPanel
        sessions={activeSessions}
        recentSecurityEvents={recentSecurityEvents}
        isLoading={isLoadingSessions}
        error={sessionsError}
        revokingSessionId={revokingSessionId}
        isRevokingAllOthers={isRevokingAllOtherSessions}
        onRefresh={onRefreshSessions}
        onRevokeSession={onRevokeSession}
        onRevokeAllOtherSessions={onRevokeAllOtherSessions}
      />

      <div className="fintech-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#10243A]">
              Firebase Firestore Preparation &amp; Collection Architecture
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">{dbStatus.statusMessage}</p>
          </div>
          <button
            type="button"
            disabled={checkingConnection}
            onClick={handleTestConnection}
            className="px-4 py-2 rounded-lg border border-slate-300 hover:border-[#10243A] text-xs font-semibold text-[#10243A] whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            {checkingConnection ? 'Checking...' : 'Check Firestore Status'}
          </button>
        </div>

        {connectionCheckResult && (
          <p
            role="status"
            className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-2.5 text-xs font-medium text-[#10243A]"
          >
            {connectionCheckResult}
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          {dbStatus.collections.map((item) => (
            <div
              key={item.collection}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-[#10243A]">
                  {item.collection}
                </span>
                <span
                  className={`text-[11px] font-semibold ${
                    dbStatus.canPersistToCloud ? 'text-[#059669]' : 'text-amber-700'
                  }`}
                >
                  {dbStatus.canPersistToCloud ? 'Connected' : 'Prepared'}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-snug">{item.purpose}</p>
            </div>
          ))}
        </div>

        <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
          Schema blueprint (<span className="font-mono">firebase-blueprint.json</span>) and zero-trust owner security rules (<span className="font-mono">firestore.rules</span>) are prepared. Demo products remain blocked from public site publishing.
        </p>
      </div>

      <div className="fintech-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-base font-bold text-[#10243A]">
            Owner Session &amp; Email Verification Status
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isCheckingVerification}
              onClick={handleRefreshAccountVerification}
              className="px-3.5 py-2 rounded-lg border border-slate-300 hover:border-[#10243A] text-xs font-semibold text-[#10243A] cursor-pointer disabled:opacity-60"
            >
              {isCheckingVerification ? 'Refreshing...' : 'Check Email Verification'}
            </button>
            {showSendVerifyBtn && (
              <button
                type="button"
                disabled={isCheckingVerification}
                onClick={handleSendVerification}
                className="px-3.5 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                Send Verification Email
              </button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-sm">
          <div>
            <p className="text-xs text-slate-500">Signed-In Email</p>
            <p className="mt-1 font-medium text-[#10243A] truncate">{session.email}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Session Mode</p>
            <p className="mt-1 font-medium text-[#059669]">{session.role}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Email Verification</p>
            <p
              className={`mt-1 font-medium ${
                session.authMode === 'firebase'
                  ? session.emailVerified
                    ? 'text-[#059669]'
                    : 'text-amber-700'
                  : 'text-slate-600'
              }`}
            >
              {session.authMode === 'firebase'
                ? session.emailVerified
                  ? 'Verified (emailVerified: true)'
                  : 'Not Verified (emailVerified: false)'
                : 'N/A (Demo Mode)'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Session Started</p>
            <p className="mt-1 font-mono text-xs text-[#10243A] tabular-nums">
              {session.signedInAt} ({session.authMode === 'firebase' ? 'Firebase Auth' : 'In-Memory'})
            </p>
          </div>
        </div>
        {verificationStatusText && (
          <p
            role="status"
            className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-2.5 text-xs font-medium text-[#10243A]"
          >
            {verificationStatusText}
          </p>
        )}
        <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
          Authentication checks <span className="font-mono">reload()</span>,{' '}
          <span className="font-mono">getIdToken(true)</span>, and{' '}
          <span className="font-mono">user.emailVerified</span> alongside Firestore{' '}
          <span className="font-mono">admins/{'{uid}'}</span> owner-only access checks.
        </p>
      </div>

      <div className="fintech-card p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-[#10243A]">
          Local Browser Storage Controls
        </h2>
        <p className="text-sm text-slate-600">
          In Demo Mode, edits are stored locally in this browser and are not synced across devices. Export a JSON backup or reset local prototype storage below.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#10243A] hover:bg-[#16324F] text-white text-xs sm:text-sm font-semibold cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Export Local Data (JSON)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onResetAllData();
              setResetDone(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 hover:border-rose-600 hover:text-rose-700 text-xs sm:text-sm font-semibold text-slate-700 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Reset All Local Prototype Data</span>
          </button>
        </div>

        {resetDone && (
          <p role="status" className="text-xs font-semibold text-[#059669]">
            All local browser prototype data has been restored to default demo values.
          </p>
        )}
      </div>
    </div>
  );
}
