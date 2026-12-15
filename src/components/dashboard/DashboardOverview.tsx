import {
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Clock,
  Database,
  DollarSign,
  FileText,
  Info,
  MousePointerClick,
  Target,
} from 'lucide-react';
import { DEMO_OVERVIEW_METRICS, DEMO_WEEKLY_PERFORMANCE } from '../../data/dashboardDemo';
import { DatabaseRuntimeStatus } from '../../services/database/databaseService';
import {
  DashboardSectionId,
  ManagedArticleItem,
  ManagedOffer,
} from '../../types/dashboard';
import { CategoryOffersChart, DemoPerformanceChart } from './DashboardCharts';

interface DashboardOverviewProps {
  offers: ManagedOffer[];
  localDrafts: ManagedArticleItem[];
  freshPublicCount?: number;
  archivedBaselineCount?: number;
  dbStatus: DatabaseRuntimeStatus;
  onSelectSection: (section: DashboardSectionId) => void;
}

export function DashboardOverview({
  offers,
  localDrafts,
  freshPublicCount = 0,
  archivedBaselineCount = 6,
  dbStatus,
  onSelectSection,
}: DashboardOverviewProps) {
  const totalOffers = offers.length;
  const activeOffers = offers.filter((o) => o.status === 'Active').length;

  const localPublishedCount = localDrafts.filter((d) => d.status === 'Published').length;
  const totalArticles = archivedBaselineCount + localDrafts.length;
  const publishedArticles = freshPublicCount > 0 ? freshPublicCount : localPublishedCount;

  const offerBadge = dbStatus.canPersistToCloud ? 'Firestore Live' : 'Demo Local';
  const offerNote = dbStatus.canPersistToCloud
    ? 'Firestore affiliateOffers'
    : 'Local browser storage';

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
      note: `${totalOffers - activeOffers} inactive`,
      badge: offerBadge,
      isDemo: false,
      icon: CheckCircle2,
    },
    {
      label: 'Total Articles',
      value: String(totalArticles),
      note: `${localDrafts.length} drafts · ${archivedBaselineCount} private baseline`,
      badge: 'Archive + Drafts',
      isDemo: false,
      icon: FileText,
    },
    {
      label: 'Published Articles',
      value: String(publishedArticles),
      note: 'Visible on public Blog (10-day policy)',
      badge: '10-Day Live',
      isDemo: false,
      icon: BookOpen,
    },
    {
      label: 'Affiliate Clicks',
      value: DEMO_OVERVIEW_METRICS.totalAffiliateClicks.toLocaleString('en-US'),
      note: 'Not real · Sample placeholder',
      badge: 'Demo Data',
      isDemo: true,
      icon: MousePointerClick,
    },
    {
      label: 'Conversions',
      value: String(DEMO_OVERVIEW_METRICS.approvedConversions),
      note: 'Not real · Sample placeholder',
      badge: 'Demo Data',
      isDemo: true,
      icon: Target,
    },
    {
      label: 'Pending Commissions',
      value: DEMO_OVERVIEW_METRICS.pendingCommissionsLabel,
      note: 'Not real · Sample placeholder',
      badge: 'Demo Data',
      isDemo: true,
      icon: Clock,
    },
    {
      label: 'Paid Commissions',
      value: DEMO_OVERVIEW_METRICS.paidCommissionsLabel,
      note: 'Not real · Sample placeholder',
      badge: 'Demo Data',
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

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7">
          <DemoPerformanceChart data={DEMO_WEEKLY_PERFORMANCE} />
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
    </div>
  );
}
