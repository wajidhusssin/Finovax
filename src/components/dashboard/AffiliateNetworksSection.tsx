import { FormEvent, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Edit3,
  ExternalLink,
  Info,
  PauseCircle,
  PlayCircle,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { PRODUCT_CATEGORIES } from '../../data/categories';
import {
  DatabaseOperationResult,
  NETWORK_FIELD_LIMITS,
  NetworkMutationInput,
  VALID_NETWORK_STATUSES,
  VALID_NETWORK_TRACKING_METHODS,
  validateAndSanitizeNetworkInput,
} from '../../services/database/collections';
import { DatabaseRuntimeStatus } from '../../services/database/databaseService';
import { sanitizeExternalUrl } from '../../services/storageService';
import { ProductCategorySlug } from '../../types';
import {
  ManagedAffiliateNetwork,
  NetworkApplicationStatus,
  NetworkTrackingMethod,
} from '../../types/dashboard';

interface AffiliateNetworksSectionProps {
  networks: ManagedAffiliateNetwork[];
  dbStatus: DatabaseRuntimeStatus;
  isLoading: boolean;
  dbError: string | null;
  onCreateNetwork: (
    input: NetworkMutationInput
  ) => Promise<DatabaseOperationResult<ManagedAffiliateNetwork>>;
  onUpdateNetwork: (
    id: string,
    input: NetworkMutationInput
  ) => Promise<DatabaseOperationResult<ManagedAffiliateNetwork>>;
  onChangeNetworkStatus: (
    network: ManagedAffiliateNetwork,
    nextStatus: NetworkApplicationStatus
  ) => Promise<DatabaseOperationResult<ManagedAffiliateNetwork>>;
  onDeleteNetwork: (id: string) => Promise<DatabaseOperationResult<void>>;
  onResetNetworks: () => Promise<DatabaseOperationResult<ManagedAffiliateNetwork[]>>;
}

interface NetworkFormState {
  name: string;
  officialWebsite: string;
  dashboardUrl: string;
  supportedCategories: ProductCategorySlug[];
  country: string;
  applicationStatus: NetworkApplicationStatus;
  trackingMethod: NetworkTrackingMethod;
  notes: string;
}

const EMPTY_FORM: NetworkFormState = {
  name: '',
  officialWebsite: 'https://',
  dashboardUrl: '',
  supportedCategories: ['credit-cards'],
  country: 'United States',
  applicationStatus: 'Researching',
  trackingMethod: 'Not Configured Yet',
  notes: '',
};

const STATUS_BADGE_CLASSES: Record<NetworkApplicationStatus, string> = {
  Researching: 'bg-sky-50 text-sky-800 border border-sky-200',
  Applied: 'bg-amber-50 text-amber-800 border border-amber-200',
  Approved: 'bg-[#059669]/10 text-[#059669] border border-[#059669]/25',
  Rejected: 'bg-rose-50 text-rose-700 border border-rose-200',
  Inactive: 'bg-slate-100 text-slate-600 border border-slate-200',
};

export function AffiliateNetworksSection({
  networks,
  dbStatus,
  isLoading,
  dbError,
  onCreateNetwork,
  onUpdateNetwork,
  onChangeNetworkStatus,
  onDeleteNetwork,
  onResetNetworks,
}: AffiliateNetworksSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | NetworkApplicationStatus>('all');
  const [originFilter, setOriginFilter] = useState<'all' | 'owner' | 'sample'>('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingNetwork, setEditingNetwork] = useState<ManagedAffiliateNetwork | null>(null);
  const [formState, setFormState] = useState<NetworkFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyNetworkId, setBusyNetworkId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const categoryTitleMap = useMemo(() => {
    const map: Record<string, string> = {};
    PRODUCT_CATEGORIES.forEach((cat) => {
      map[cat.slug] = cat.title;
    });
    return map;
  }, []);

  const summaryCounts = useMemo(() => {
    const approvedPartnerships = networks.filter(
      (n) => !n.isDemoSeed && n.applicationStatus === 'Approved'
    ).length;
    const inPipeline = networks.filter(
      (n) =>
        !n.isDemoSeed &&
        (n.applicationStatus === 'Researching' || n.applicationStatus === 'Applied')
    ).length;
    const sampleCount = networks.filter((n) => n.isDemoSeed).length;
    return {
      total: networks.length,
      approvedPartnerships,
      inPipeline,
      sampleCount,
    };
  }, [networks]);

  const filteredNetworks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return networks.filter((net) => {
      const categoryNames = net.supportedCategories
        .map((slug) => categoryTitleMap[slug] || slug)
        .join(' ')
        .toLowerCase();

      const matchesQuery =
        !q ||
        net.name.toLowerCase().includes(q) ||
        net.country.toLowerCase().includes(q) ||
        net.trackingMethod.toLowerCase().includes(q) ||
        net.notes.toLowerCase().includes(q) ||
        categoryNames.includes(q);

      const matchesStatus =
        statusFilter === 'all' || net.applicationStatus === statusFilter;

      const matchesOrigin =
        originFilter === 'all' ||
        (originFilter === 'owner' && !net.isDemoSeed) ||
        (originFilter === 'sample' && net.isDemoSeed);

      return matchesQuery && matchesStatus && matchesOrigin;
    });
  }, [networks, searchQuery, statusFilter, originFilter, categoryTitleMap]);

  const openAddModal = () => {
    setEditingNetwork(null);
    setFormState(EMPTY_FORM);
    setFormError('');
    setIsModalOpen(true);
  };

  const openEditModal = (network: ManagedAffiliateNetwork) => {
    setEditingNetwork(network);
    setFormState({
      name: network.name,
      officialWebsite: network.officialWebsite,
      dashboardUrl: network.dashboardUrl,
      supportedCategories:
        network.supportedCategories.length > 0 ? network.supportedCategories : ['credit-cards'],
      country: network.country,
      applicationStatus: network.applicationStatus,
      trackingMethod: network.trackingMethod,
      notes: network.notes,
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const toggleCategory = (slug: ProductCategorySlug) => {
    setFormState((prev) => {
      const exists = prev.supportedCategories.includes(slug);
      const next = exists
        ? prev.supportedCategories.filter((item) => item !== slug)
        : [...prev.supportedCategories, slug];
      return { ...prev, supportedCategories: next };
    });
  };

  const handleSaveForm = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const validation = validateAndSanitizeNetworkInput({
      ...formState,
      isDemoSeed: editingNetwork ? editingNetwork.isDemoSeed : false,
    });

    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }

    setIsSaving(true);
    setFormError('');

    const result = editingNetwork
      ? await onUpdateNetwork(editingNetwork.id, validation.sanitized)
      : await onCreateNetwork(validation.sanitized);

    setIsSaving(false);

    if (!result.ok) {
      setFormError(result.error || 'Unable to save affiliate network record.');
      return;
    }

    const storageLabel =
      result.storageMode === 'firestore'
        ? 'Firestore (affiliateNetworks)'
        : 'local Demo Mode storage';
    setFeedbackBanner(
      `${editingNetwork ? 'Updated' : 'Saved'} "${validation.sanitized.name}" in ${storageLabel}.`
    );
    setIsModalOpen(false);
  };

  const handleDeactivateOrRestore = async (network: ManagedAffiliateNetwork) => {
    const nextStatus: NetworkApplicationStatus =
      network.applicationStatus === 'Inactive' ? 'Researching' : 'Inactive';
    setBusyNetworkId(network.id);
    const res = await onChangeNetworkStatus(network, nextStatus);
    setBusyNetworkId(null);

    if (!res.ok) {
      setFeedbackBanner(res.error || 'Unable to update network status.');
      return;
    }

    const storageLabel =
      res.storageMode === 'firestore' ? 'Firestore' : 'local Demo Mode storage';
    setFeedbackBanner(
      nextStatus === 'Inactive'
        ? `Deactivated "${network.name}" (marked Inactive) in ${storageLabel}.`
        : `Restored "${network.name}" to Researching in ${storageLabel}.`
    );
  };

  const handleDelete = async (id: string) => {
    const target = networks.find((n) => n.id === id);
    setBusyNetworkId(id);
    const res = await onDeleteNetwork(id);
    setBusyNetworkId(null);
    setConfirmDeleteId(null);

    if (!res.ok) {
      setFeedbackBanner(res.error || 'Unable to delete network record.');
      return;
    }

    if (target) {
      const storageLabel =
        res.storageMode === 'firestore' ? 'Firestore' : 'local Demo Mode storage';
      setFeedbackBanner(`Deleted "${target.name}" from ${storageLabel}.`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Prototype Safety & Persistence Banner */}
      <div className="fintech-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          {dbStatus.canPersistToCloud ? (
            <Database className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <Info className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <div className="space-y-1 text-xs sm:text-sm text-slate-600">
            <p className="font-semibold text-[#10243A]">{dbStatus.statusTitle}</p>
            <p>
              Track prospective and approved U.S. affiliate networks in your owner-only{' '}
              <span className="font-mono text-xs">affiliateNetworks</span> collection.
            </p>
            <p className="text-xs text-slate-500">
              External network APIs and automated postback sync are not connected yet — do not enter API secrets, passwords, or postback keys.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!dbStatus.canPersistToCloud && (
            <button
              type="button"
              onClick={async () => {
                const res = await onResetNetworks();
                setFeedbackBanner(
                  res.ok
                    ? 'Restored sample placeholder networks in local browser storage.'
                    : res.error || 'Unable to reset sample networks.'
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 hover:border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Samples</span>
            </button>
          )}

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Connect New Network</span>
          </button>
        </div>
      </div>

      {/* Summary Counts */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="fintech-card p-4">
          <p className="text-xs font-medium text-slate-500">Total Network Records</p>
          <p className="font-display text-2xl font-bold text-[#10243A] mt-1 tabular-nums">
            {summaryCounts.total}
          </p>
        </div>
        <div className="fintech-card p-4">
          <p className="text-xs font-medium text-slate-500">Approved Partnerships (Owner)</p>
          <p className="font-display text-2xl font-bold text-[#059669] mt-1 tabular-nums">
            {summaryCounts.approvedPartnerships}
          </p>
        </div>
        <div className="fintech-card p-4">
          <p className="text-xs font-medium text-slate-500">Researching / Applied</p>
          <p className="font-display text-2xl font-bold text-[#10243A] mt-1 tabular-nums">
            {summaryCounts.inPipeline}
          </p>
        </div>
        <div className="fintech-card p-4">
          <p className="text-xs font-medium text-slate-500">Sample Placeholders</p>
          <p className="font-display text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {summaryCounts.sampleCount}
          </p>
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

      {feedbackBanner && (
        <div
          role="status"
          className="bg-[#059669]/[0.07] border border-[#059669]/30 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-[#10243A]"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" aria-hidden="true" />
            <span>{feedbackBanner}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            aria-label="Dismiss notice"
            className="text-slate-500 hover:text-[#10243A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search & Filters */}
      <div className="fintech-card p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search network name, category, country, or tracking method..."
            aria-label="Search affiliate networks"
            className="w-full pl-10 pr-4 py-2 rounded-lg border border-slate-200 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by record type"
            value={originFilter}
            onChange={(e) => setOriginFilter(e.target.value as 'all' | 'owner' | 'sample')}
            className="px-3 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
          >
            <option value="all">All Record Types</option>
            <option value="owner">Owner Records Only</option>
            <option value="sample">Sample Placeholders</option>
          </select>

          <select
            aria-label="Filter by application status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | NetworkApplicationStatus)
            }
            className="px-3 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
          >
            <option value="all">All Statuses</option>
            {VALID_NETWORK_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Network Directory List */}
      <div className="fintech-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#10243A]">
              Affiliate Network Directory
            </h2>
            <p className="text-xs text-slate-500">
              Showing {filteredNetworks.length} of {networks.length} stored records
            </p>
          </div>
        </div>

        {isLoading ? (
          <div className="p-10 text-center text-sm text-slate-600">
            Loading affiliate network records...
          </div>
        ) : filteredNetworks.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="font-display text-lg font-bold text-[#10243A]">
              {networks.length === 0
                ? 'No affiliate network records saved yet'
                : 'No matching affiliate networks found'}
            </p>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              {networks.length === 0
                ? 'Click "Connect New Network" to add your first affiliate network record for research, application tracking, or partnership management.'
                : 'Clear your search filters or add a new affiliate network record.'}
            </p>
            <div className="flex items-center justify-center gap-3 pt-1">
              {networks.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('all');
                    setOriginFilter('all');
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Clear Filters
                </button>
              )}
              <button
                type="button"
                onClick={openAddModal}
                className="px-4 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                Connect New Network
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredNetworks.map((net) => {
              const safeWebsite = sanitizeExternalUrl(net.officialWebsite);
              const safeDashboard = net.dashboardUrl
                ? sanitizeExternalUrl(net.dashboardUrl)
                : null;
              const isApprovedPartnership =
                !net.isDemoSeed && net.applicationStatus === 'Approved';
              const isInactive = net.applicationStatus === 'Inactive';
              const isBusy = busyNetworkId === net.id;

              return (
                <div
                  key={net.id}
                  className={`p-5 sm:p-6 flex flex-col lg:flex-row lg:items-start justify-between gap-5 ${
                    isInactive ? 'bg-slate-50/70' : 'hover:bg-slate-50/40'
                  }`}
                >
                  <div className="space-y-2.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-bold text-[#10243A]">
                        {net.name}
                      </h3>

                      {net.isDemoSeed ? (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                          Sample Placeholder (Demo)
                        </span>
                      ) : isApprovedPartnership ? (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#059669] text-white">
                          Approved Partnership · Owner Record
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#10243A]/5 text-[#10243A] border border-slate-200">
                          Owner Record
                        </span>
                      )}

                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          STATUS_BADGE_CLASSES[net.applicationStatus]
                        }`}
                      >
                        Status: {net.applicationStatus}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span>
                        <strong className="text-[#10243A]">Country:</strong> {net.country}
                      </span>
                      <span>
                        <strong className="text-[#10243A]">Tracking:</strong> {net.trackingMethod}
                      </span>
                      <span className="font-mono text-slate-500">Updated {net.updatedAt}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-slate-500 mr-1">
                        Categories:
                      </span>
                      {net.supportedCategories.map((slug) => (
                        <span
                          key={slug}
                          className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium"
                        >
                          {categoryTitleMap[slug] || slug}
                        </span>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
                      {safeWebsite && (
                        <a
                          href={safeWebsite}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#059669] hover:underline font-medium"
                        >
                          <span>Official Website</span>
                          <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                        </a>
                      )}
                      {safeDashboard && (
                        <a
                          href={safeDashboard}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#10243A] hover:text-[#059669] hover:underline font-medium"
                        >
                          <span>Affiliate Dashboard</span>
                          <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                        </a>
                      )}
                    </div>

                    {net.notes && (
                      <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2">
                        {net.notes}
                      </p>
                    )}

                    {net.isDemoSeed && (
                      <p className="text-[11px] font-medium text-amber-800">
                        Sample placeholder record only — not a verified or connected commercial partnership.
                      </p>
                    )}
                  </div>

                  {/* Row Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {confirmDeleteId === net.id ? (
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(net.id)}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                        >
                          {isBusy ? 'Deleting...' : 'Confirm Delete'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(net)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:border-[#10243A] text-xs font-semibold text-[#10243A] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeactivateOrRestore(net)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                            isInactive
                              ? 'border-[#059669]/30 text-[#059669] hover:bg-[#059669]/5'
                              : 'border-slate-200 text-slate-700 hover:border-amber-400 hover:text-amber-800'
                          }`}
                        >
                          {isInactive ? (
                            <>
                              <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Reactivate</span>
                            </>
                          ) : (
                            <>
                              <PauseCircle className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Deactivate</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(net.id)}
                          aria-label={`Delete ${net.name}`}
                          className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-rose-700 hover:border-rose-200 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Connect / Edit Affiliate Network Modal */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="network-editor-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A1829]/65 backdrop-blur-xs"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl p-6 sm:p-8 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2
                  id="network-editor-title"
                  className="font-display text-xl font-bold text-[#10243A]"
                >
                  {editingNetwork ? 'Edit Affiliate Network' : 'Connect New Network'} (
                  {dbStatus.canPersistToCloud ? 'Firestore' : 'Local Demo Mode'})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {dbStatus.canPersistToCloud
                    ? 'Saves directly to your owner-only Firestore affiliateNetworks collection.'
                    : 'Saved in local browser storage for Demo Mode.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Close network form"
                className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
              <span>
                <strong>No credentials or secrets:</strong> Do not enter API keys, passwords, postback secrets, or private tokens here. Record only public network details, portal URLs, and status notes.
              </span>
            </div>

            <form onSubmit={handleSaveForm} noValidate className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="network-name"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Network Name
                  </label>
                  <input
                    id="network-name"
                    type="text"
                    maxLength={NETWORK_FIELD_LIMITS.nameMax}
                    value={formState.name}
                    onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                    placeholder="e.g., Partner Network Name"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="network-website"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Official Website
                  </label>
                  <input
                    id="network-website"
                    type="url"
                    maxLength={NETWORK_FIELD_LIMITS.urlMax}
                    value={formState.officialWebsite}
                    onChange={(e) =>
                      setFormState({ ...formState, officialWebsite: e.target.value })
                    }
                    placeholder="https://network-website.example"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="network-dashboard-url"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Affiliate Dashboard URL (Optional)
                  </label>
                  <input
                    id="network-dashboard-url"
                    type="url"
                    maxLength={NETWORK_FIELD_LIMITS.urlMax}
                    value={formState.dashboardUrl}
                    onChange={(e) =>
                      setFormState({ ...formState, dashboardUrl: e.target.value })
                    }
                    placeholder="https://portal.network-website.example"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <span className="block text-xs font-semibold text-[#10243A] mb-2">
                    Supported Financial Categories
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {PRODUCT_CATEGORIES.map((cat) => {
                      const checked = formState.supportedCategories.includes(cat.slug);
                      return (
                        <label
                          key={cat.slug}
                          className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                            checked
                              ? 'border-[#059669] bg-[#059669]/5 text-[#10243A]'
                              : 'border-slate-200 text-slate-600 hover:border-slate-300'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCategory(cat.slug)}
                            className="accent-[#059669] rounded-xs"
                          />
                          <span className="truncate">{cat.title}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="network-country"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Country
                  </label>
                  <input
                    id="network-country"
                    type="text"
                    maxLength={NETWORK_FIELD_LIMITS.countryMax}
                    value={formState.country}
                    onChange={(e) => setFormState({ ...formState, country: e.target.value })}
                    placeholder="United States"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="network-status"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Application Status
                  </label>
                  <select
                    id="network-status"
                    value={formState.applicationStatus}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        applicationStatus: e.target.value as NetworkApplicationStatus,
                      })
                    }
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  >
                    {VALID_NETWORK_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="network-tracking-method"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Tracking Method
                  </label>
                  <select
                    id="network-tracking-method"
                    value={formState.trackingMethod}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        trackingMethod: e.target.value as NetworkTrackingMethod,
                      })
                    }
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  >
                    {VALID_NETWORK_TRACKING_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {method}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="network-notes"
                      className="block text-xs font-semibold text-[#10243A]"
                    >
                      Internal Notes (Optional)
                    </label>
                    <span className="text-[11px] font-mono text-slate-400">
                      {formState.notes.length}/{NETWORK_FIELD_LIMITS.notesMax}
                    </span>
                  </div>
                  <textarea
                    id="network-notes"
                    rows={2}
                    maxLength={NETWORK_FIELD_LIMITS.notesMax}
                    value={formState.notes}
                    onChange={(e) => setFormState({ ...formState, notes: e.target.value })}
                    placeholder="Application timeline, program eligibility notes, or compliance reminders (no secrets)..."
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  />
                </div>
              </div>

              {formError && (
                <p role="alert" className="text-xs font-semibold text-rose-700">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 rounded-lg bg-[#059669] hover:bg-[#047857] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {isSaving
                    ? 'Saving...'
                    : editingNetwork
                    ? 'Save Network Changes'
                    : 'Save Network Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
