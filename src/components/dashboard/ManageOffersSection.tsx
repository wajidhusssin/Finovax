import { FormEvent, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Edit3,
  ExternalLink,
  Info,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { PRODUCT_CATEGORIES } from '../../data/categories';
import {
  DatabaseOperationResult,
  OfferMutationInput,
  validateAndSanitizeOfferInput,
} from '../../services/database/collections';
import { DatabaseRuntimeStatus } from '../../services/database/databaseService';
import { sanitizeExternalUrl } from '../../services/storageService';
import { ProductCategorySlug } from '../../types';
import {
  ApprovalStatus,
  CommissionType,
  ManagedOffer,
  OfferStatus,
} from '../../types/dashboard';

interface ManageOffersSectionProps {
  offers: ManagedOffer[];
  dbStatus: DatabaseRuntimeStatus;
  isLoading: boolean;
  dbError: string | null;
  onCreateOffer: (input: OfferMutationInput) => Promise<DatabaseOperationResult<ManagedOffer>>;
  onUpdateOffer: (
    id: string,
    input: OfferMutationInput
  ) => Promise<DatabaseOperationResult<ManagedOffer>>;
  onToggleOfferStatus: (offer: ManagedOffer) => Promise<DatabaseOperationResult<ManagedOffer>>;
  onDeleteOffer: (id: string) => Promise<DatabaseOperationResult<void>>;
  onResetOffers: () => Promise<DatabaseOperationResult<ManagedOffer[]>>;
  onBuildOfferArticle?: (offer: ManagedOffer) => void;
}

interface OfferFormState {
  providerName: string;
  productName: string;
  categorySlug: ProductCategorySlug;
  affiliateUrl: string;
  commissionType: CommissionType;
  commissionAmount: string;
  country: string;
  approvalStatus: ApprovalStatus;
  status: OfferStatus;
  notes: string;
}

const EMPTY_FORM: OfferFormState = {
  providerName: '',
  productName: '',
  categorySlug: 'credit-cards',
  affiliateUrl: 'https://example.com/sample-offer',
  commissionType: 'Sample / TBD',
  commissionAmount: '$0.00 (Sample)',
  country: 'United States',
  approvalStatus: 'Sample',
  status: 'Active',
  notes: '',
};

export function ManageOffersSection({
  offers,
  dbStatus,
  isLoading,
  dbError,
  onCreateOffer,
  onUpdateOffer,
  onToggleOfferStatus,
  onDeleteOffer,
  onResetOffers,
  onBuildOfferArticle,
}: ManageOffersSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | OfferStatus>('all');
  const [approvalFilter, setApprovalFilter] = useState<'all' | ApprovalStatus>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] = useState<OfferFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const categoryTitleMap = useMemo(() => {
    const map: Record<string, string> = {};
    PRODUCT_CATEGORIES.forEach((c) => {
      map[c.slug] = c.title;
    });
    return map;
  }, []);

  const inactiveOffers = useMemo(
    () => offers.filter((o) => o.status !== 'Active'),
    [offers]
  );

  const pendingOffers = useMemo(
    () =>
      offers.filter(
        (o) => o.approvalStatus === 'Pending' || o.approvalStatus === 'In Review'
      ),
    [offers]
  );

  const filteredOffers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return offers.filter((offer) => {
      const matchesQuery =
        !q ||
        offer.providerName.toLowerCase().includes(q) ||
        offer.productName.toLowerCase().includes(q) ||
        offer.country.toLowerCase().includes(q) ||
        offer.commissionType.toLowerCase().includes(q) ||
        (categoryTitleMap[offer.categorySlug] || '').toLowerCase().includes(q);
      const matchesCategory = categoryFilter === 'all' || offer.categorySlug === categoryFilter;
      const matchesStatus = statusFilter === 'all' || offer.status === statusFilter;
      const matchesApproval =
        approvalFilter === 'all' || offer.approvalStatus === approvalFilter;
      return matchesQuery && matchesCategory && matchesStatus && matchesApproval;
    });
  }, [offers, searchQuery, categoryFilter, statusFilter, approvalFilter, categoryTitleMap]);

  const openAddModal = () => {
    setEditingId(null);
    setFormState(EMPTY_FORM);
    setFormError('');
    setIsModalOpen(true);
  };

  const openEditModal = (offer: ManagedOffer) => {
    setEditingId(offer.id);
    setFormState({
      providerName: offer.providerName,
      productName: offer.productName,
      categorySlug: offer.categorySlug,
      affiliateUrl: offer.affiliateUrl,
      commissionType: offer.commissionType,
      commissionAmount: offer.commissionAmount,
      country: offer.country,
      approvalStatus: offer.approvalStatus,
      status: offer.status,
      notes: offer.notes,
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const handleSaveForm = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const validation = validateAndSanitizeOfferInput({
      ...formState,
      publishToPublicSite: false,
    });
    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }

    setIsSaving(true);
    setFormError('');

    const result = editingId
      ? await onUpdateOffer(editingId, validation.sanitized)
      : await onCreateOffer(validation.sanitized);

    setIsSaving(false);

    if (!result.ok) {
      setFormError(result.error || 'Unable to save offer.');
      return;
    }

    const storageLabel =
      result.storageMode === 'firestore' ? 'Firestore (affiliateOffers)' : 'local Demo Mode storage';
    setFeedbackBanner(
      `${editingId ? 'Updated' : 'Added'} "${validation.sanitized.productName}" (${validation.sanitized.providerName}) in ${storageLabel}.`
    );
    setIsModalOpen(false);
  };

  const handleDelete = async (id: string) => {
    const target = offers.find((o) => o.id === id);
    const res = await onDeleteOffer(id);
    setConfirmDeleteId(null);
    if (!res.ok) {
      setFeedbackBanner(res.error || 'Delete failed.');
      return;
    }
    if (target) {
      const storageLabel =
        res.storageMode === 'firestore' ? 'Firestore' : 'local Demo Mode storage';
      setFeedbackBanner(`Deleted "${target.productName}" from ${storageLabel}.`);
    }
  };

  const toggleStatus = async (offer: ManagedOffer) => {
    const res = await onToggleOfferStatus(offer);
    if (!res.ok || !res.data) {
      setFeedbackBanner(res.error || 'Unable to update offer status.');
      return;
    }
    const storageLabel = res.storageMode === 'firestore' ? 'Firestore' : 'Demo Mode storage';
    setFeedbackBanner(`Set "${offer.productName}" to ${res.data.status} in ${storageLabel}.`);
  };

  return (
    <div className="space-y-6">
      {/* Database Service / Demo Mode Status Banner */}
      <div className="fintech-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          {dbStatus.canPersistToCloud ? (
            <Database className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <Info className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <div className="space-y-1 text-xs sm:text-sm text-slate-600">
            <p className="font-semibold text-[#10243A]">{dbStatus.statusTitle}</p>
            <p>{dbStatus.statusMessage}</p>
            <p className="text-xs text-slate-500">
              Offer records remain internal to the Owner Console — demo offers are never published to the public website.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!dbStatus.canPersistToCloud && (
            <button
              type="button"
              onClick={async () => {
                const res = await onResetOffers();
                setFeedbackBanner(
                  res.ok
                    ? 'Restored default sample demo offers in local browser storage.'
                    : res.error || 'Unable to reset demo offers.'
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 hover:border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Demo Offers</span>
            </button>
          )}

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add Offer</span>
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

      {(inactiveOffers.length > 0 || pendingOffers.length > 0) && (
        <div
          role="status"
          className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-amber-800"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong className="font-semibold">Affiliate Offer Status Alert:</strong>{' '}
              {inactiveOffers.length} offer(s) currently paused/inactive (linked public affiliate CTAs are automatically suppressed) ·{' '}
              {pendingOffers.length} pending network approval.
            </span>
          </div>
          {inactiveOffers.length > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === 'Inactive' ? 'all' : 'Inactive')}
              className="px-3 py-1.5 rounded-lg bg-[#10243A] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {statusFilter === 'Inactive' ? 'Show All Offers' : `View Inactive (${inactiveOffers.length})`}
            </button>
          )}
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

      {/* Search & Filter Controls */}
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
            placeholder="Search provider, product name, category, or country..."
            aria-label="Search affiliate offers"
            className="w-full pl-10 pr-4 py-2 rounded-lg border border-slate-200 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by product category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
          >
            <option value="all">All Categories</option>
            {PRODUCT_CATEGORIES.map((cat) => (
              <option key={cat.slug} value={cat.slug}>
                {cat.title}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by approval status"
            value={approvalFilter}
            onChange={(e) => setApprovalFilter(e.target.value as 'all' | ApprovalStatus)}
            className="px-3 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
          >
            <option value="all">All Approvals</option>
            <option value="Sample">Sample</option>
            <option value="Approved">Approved</option>
            <option value="Pending">Pending</option>
            <option value="In Review">In Review</option>
            <option value="Rejected">Rejected</option>
          </select>

          <div
            role="group"
            aria-label="Filter by active status"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg"
          >
            {(['all', 'Active', 'Inactive'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  statusFilter === status
                    ? 'bg-white text-[#10243A] shadow-xs'
                    : 'text-slate-600 hover:text-[#10243A]'
                }`}
              >
                {status === 'all' ? 'All' : status}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Offers Table */}
      <div className="fintech-card overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-sm text-slate-600">
            Loading affiliate offers from repository...
          </div>
        ) : filteredOffers.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="font-display text-lg font-bold text-[#10243A]">
              No matching offers found
            </p>
            <p className="text-sm text-slate-600">
              Adjust your search filters or add a new offer entry to the catalog.
            </p>
            <div className="flex items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCategoryFilter('all');
                  setApprovalFilter('all');
                  setStatusFilter('all');
                }}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm font-semibold text-slate-700 cursor-pointer"
              >
                Clear Filters
              </button>
              <button
                type="button"
                onClick={openAddModal}
                className="px-4 py-2 rounded-lg bg-[#059669] text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                Add Offer
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] uppercase tracking-wider font-semibold text-slate-500">
                  <th className="py-3 px-5">Provider &amp; Product Name</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Commission</th>
                  <th className="py-3 px-4">Country</th>
                  <th className="py-3 px-4">Approval</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOffers.map((offer) => {
                  const safeLink = sanitizeExternalUrl(offer.affiliateUrl);
                  return (
                    <tr key={offer.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-5">
                        <p className="font-semibold text-[#10243A]">{offer.productName}</p>
                        <p className="text-xs text-slate-600">{offer.providerName}</p>
                        <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                          {safeLink ? (
                            <a
                              href={safeLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 hover:text-[#059669] truncate max-w-[210px]"
                            >
                              <span className="truncate">{safeLink}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                            </a>
                          ) : (
                            <span>Invalid URL</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 whitespace-nowrap">
                        {categoryTitleMap[offer.categorySlug] || offer.categorySlug}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {offer.commissionType} · {offer.commissionAmount}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">
                        {offer.country}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                        {offer.approvalStatus}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void toggleStatus(offer)}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                            offer.status === 'Active'
                              ? 'bg-[#059669]/10 text-[#059669] hover:bg-[#059669]/20'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {offer.status}
                        </button>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        {confirmDeleteId === offer.id ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleDelete(offer.id)}
                              className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 rounded-md border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            {onBuildOfferArticle && (
                              <button
                                type="button"
                                onClick={() => onBuildOfferArticle(offer)}
                                aria-label={`Build SEO Article for ${offer.productName}`}
                                title="Build Affiliate SEO Article"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#059669]/10 text-[#059669] hover:bg-[#059669]/20 text-xs font-semibold cursor-pointer"
                              >
                                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                                <span className="hidden xl:inline">SEO Article</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditModal(offer)}
                              aria-label={`Edit ${offer.productName}`}
                              title="Edit Offer"
                              className="p-2 rounded-lg text-slate-600 hover:text-[#10243A] hover:bg-slate-100 cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(offer.id)}
                              aria-label={`Delete ${offer.productName}`}
                              title="Delete Offer"
                              className="p-2 rounded-lg text-slate-600 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Offer Modal */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="offer-editor-title"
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
                  id="offer-editor-title"
                  className="font-display text-xl font-bold text-[#10243A]"
                >
                  {editingId ? 'Edit Offer' : 'Add Offer'} (
                  {dbStatus.canPersistToCloud ? 'Firestore' : 'Local Demo Mode'})
                </h2>
                <p className="text-xs text-slate-500">
                  {dbStatus.canPersistToCloud
                    ? 'Saves directly to your owner-only Firestore affiliateOffers collection.'
                    : 'Saved temporarily in local browser storage — configure Firebase to persist across devices.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Close offer editor"
                className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} noValidate className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="offer-provider"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Provider Name
                  </label>
                  <input
                    id="offer-provider"
                    type="text"
                    value={formState.providerName}
                    onChange={(e) => setFormState({ ...formState, providerName: e.target.value })}
                    placeholder="e.g., Sample Financial Partner"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="offer-product"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Product Name
                  </label>
                  <input
                    id="offer-product"
                    type="text"
                    value={formState.productName}
                    onChange={(e) => setFormState({ ...formState, productName: e.target.value })}
                    placeholder="e.g., Sample Cash-Back Card"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="offer-category"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Category
                  </label>
                  <select
                    id="offer-category"
                    value={formState.categorySlug}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        categorySlug: e.target.value as ProductCategorySlug,
                      })
                    }
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  >
                    {PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat.slug} value={cat.slug}>
                        {cat.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="offer-country"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Country
                  </label>
                  <input
                    id="offer-country"
                    type="text"
                    value={formState.country}
                    onChange={(e) => setFormState({ ...formState, country: e.target.value })}
                    placeholder="United States"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="offer-url"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Affiliate URL
                  </label>
                  <input
                    id="offer-url"
                    type="url"
                    value={formState.affiliateUrl}
                    onChange={(e) => setFormState({ ...formState, affiliateUrl: e.target.value })}
                    placeholder="https://example.com/partner-link"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="offer-comm-type"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Commission Type
                  </label>
                  <select
                    id="offer-comm-type"
                    value={formState.commissionType}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        commissionType: e.target.value as CommissionType,
                      })
                    }
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  >
                    <option value="Sample / TBD">Sample / TBD</option>
                    <option value="CPA">CPA</option>
                    <option value="CPL">CPL</option>
                    <option value="RevShare">RevShare</option>
                    <option value="Flat Fee">Flat Fee</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="offer-comm-amount"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Commission Amount
                  </label>
                  <input
                    id="offer-comm-amount"
                    type="text"
                    value={formState.commissionAmount}
                    onChange={(e) =>
                      setFormState({ ...formState, commissionAmount: e.target.value })
                    }
                    placeholder="$0.00 (Sample)"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="offer-approval"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Approval Status
                  </label>
                  <select
                    id="offer-approval"
                    value={formState.approvalStatus}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        approvalStatus: e.target.value as ApprovalStatus,
                      })
                    }
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  >
                    <option value="Sample">Sample</option>
                    <option value="Pending">Pending</option>
                    <option value="In Review">In Review</option>
                    <option value="Approved">Approved</option>
                    <option value="Rejected">Rejected</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="offer-status"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Active/Inactive Status
                  </label>
                  <select
                    id="offer-status"
                    value={formState.status}
                    onChange={(e) =>
                      setFormState({ ...formState, status: e.target.value as OfferStatus })
                    }
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="offer-notes"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Internal Notes (Optional)
                  </label>
                  <textarea
                    id="offer-notes"
                    rows={2}
                    value={formState.notes}
                    onChange={(e) => setFormState({ ...formState, notes: e.target.value })}
                    placeholder="Disclosure notes or target comparison placement..."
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
                  {isSaving ? 'Saving...' : editingId ? 'Save Offer' : 'Add Offer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
