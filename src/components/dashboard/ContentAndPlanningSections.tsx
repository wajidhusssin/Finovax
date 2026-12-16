import { FormEvent, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Info,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { PRODUCT_CATEGORIES } from '../../data/categories';
import {
  ARTICLE_FIELD_LIMITS,
  ArticleDraftMutationInput,
  CALENDAR_TASK_FIELD_LIMITS,
  CAMPAIGN_FIELD_LIMITS,
  CalendarTaskMutationInput,
  CampaignDoc,
  CampaignMutationInput,
  DatabaseOperationResult,
  VALID_CALENDAR_CHANNELS,
  VALID_CAMPAIGN_PLATFORMS,
  VALID_CAMPAIGN_STATUSES,
  validateAndSanitizeArticleDraftInput,
  validateAndSanitizeCalendarTaskInput,
  validateAndSanitizeCampaignInput,
} from '../../services/database/collections';
import { DatabaseRuntimeStatus } from '../../services/database/databaseService';
import { BlogArticle, PageSlug } from '../../types';
import {
  CalendarTask,
  DashboardSectionId,
  ManagedArticleItem,
  SocialCampaign,
} from '../../types/dashboard';
import { PublishConfirmModal } from './PublishConfirmModal';

/* 2. AI Content Studio */
interface AIContentStudioProps {
  dbStatus: DatabaseRuntimeStatus;
  onSaveDraft: (
    input: ArticleDraftMutationInput
  ) => Promise<DatabaseOperationResult<ManagedArticleItem>>;
  onSelectSection: (section: DashboardSectionId) => void;
}

export function AIContentStudioSection({
  dbStatus,
  onSaveDraft,
  onSelectSection,
}: AIContentStudioProps) {
  const [topic, setTopic] = useState('How to Compare APR vs. Origination Fees on Personal Loans');
  const [categoryLabel, setCategoryLabel] = useState('Personal Loans');
  const [generatedOutline, setGeneratedOutline] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleGenerateLocalTemplate = (e: FormEvent) => {
    e.preventDefault();
    const cleanTopic = topic.trim() || 'U.S. Financial Product Comparison Guide';
    setGeneratedOutline(
      `Title Idea: ${cleanTopic}\nCategory: ${categoryLabel}\n\n1. Introduction: Explain why U.S. consumers should compare total cost, fees, and official disclosures rather than headline rates alone.\n2. Key Evaluation Criteria: Break down APR, fee schedules, eligibility factors, and state-level considerations.\n3. Verification Checklist: Remind readers to confirm current terms directly with licensed providers.\n4. FAQ Section: Answer two plain-English reader questions.`
    );
    setSavedNotice(null);
    setSaveError(null);
  };

  const handleSendToManager = async () => {
    if (!generatedOutline.trim()) return;
    setIsSaving(true);
    setSaveError(null);
    setSavedNotice(null);

    const res = await onSaveDraft({
      title: topic.trim() || 'Untitled Educational Draft',
      categoryLabel,
      summary: generatedOutline.split('\n').slice(0, 3).join(' '),
      bodyMarkdown: generatedOutline,
    });

    setIsSaving(false);
    if (!res.ok) {
      setSaveError(res.error || 'Unable to save draft to Blog Manager.');
      return;
    }

    setSavedNotice(
      res.storageMode === 'firestore'
        ? 'Saved as a Draft in Firestore (articles) and added to Blog Manager.'
        : 'Saved locally to Blog Manager.'
    );
  };

  return (
    <div className="space-y-6">
      <div className="fintech-card p-5 flex items-start gap-3 text-xs sm:text-sm text-slate-600">
        <Info className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <p className="font-semibold text-[#10243A]">
            External AI Generation API Not Connected
          </p>
          <p className="mt-0.5">
            No external AI API is called here. Clicking Build creates a structured editorial outline template that you can edit and save as a Draft to Blog Manager ({dbStatus.canPersistToCloud ? 'Firestore articles' : 'local browser storage'}).
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleGenerateLocalTemplate}
          className="lg:col-span-5 fintech-card p-6 space-y-4"
        >
          <h2 className="font-display text-base font-bold text-[#10243A]">
            Editorial Brief Builder (Local Template)
          </h2>

          <div>
            <label
              htmlFor="studio-topic"
              className="block text-xs font-semibold text-[#10243A] mb-1.5"
            >
              Article Topic
            </label>
            <input
              id="studio-topic"
              type="text"
              maxLength={ARTICLE_FIELD_LIMITS.titleMax}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
            />
          </div>

          <div>
            <label
              htmlFor="studio-category"
              className="block text-xs font-semibold text-[#10243A] mb-1.5"
            >
              Target Financial Category
            </label>
            <select
              id="studio-category"
              value={categoryLabel}
              onChange={(e) => setCategoryLabel(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
            >
              {PRODUCT_CATEGORIES.map((c) => (
                <option key={c.slug} value={c.title}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-sm font-semibold cursor-pointer"
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>Build Local Outline Template</span>
          </button>
        </form>

        <div className="lg:col-span-7 fintech-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-bold text-[#10243A]">
              Structured Draft Preview
            </h2>
            {generatedOutline && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSendToManager()}
                className="px-4 py-2 rounded-lg bg-[#10243A] hover:bg-[#16324F] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {isSaving ? 'Saving...' : 'Save Draft to Blog Manager'}
              </button>
            )}
          </div>

          <textarea
            rows={10}
            value={generatedOutline}
            onChange={(e) => setGeneratedOutline(e.target.value)}
            placeholder="Click 'Build Local Outline Template' to generate an editable educational brief..."
            aria-label="Draft outline content"
            className="w-full p-3.5 rounded-lg border border-slate-200 bg-slate-50 text-sm text-[#10243A] font-sans leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
          />

          {saveError && (
            <p role="alert" className="text-xs font-semibold text-rose-700">
              {saveError}
            </p>
          )}

          {savedNotice && (
            <div className="flex items-center justify-between gap-3 text-xs sm:text-sm text-[#059669] font-medium">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>{savedNotice}</span>
              </span>
              <button
                type="button"
                onClick={() => onSelectSection('content-manager')}
                className="font-semibold underline cursor-pointer"
              >
                Open Blog Manager
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* 3. Content Manager */
interface ContentManagerProps {
  localDrafts: ManagedArticleItem[];
  archivedBaselineArticles?: BlogArticle[];
  dbStatus: DatabaseRuntimeStatus;
  isLoading: boolean;
  dbError: string | null;
  onCreateDraft: (
    input: ArticleDraftMutationInput
  ) => Promise<DatabaseOperationResult<ManagedArticleItem>>;
  onUpdateDraft: (
    id: string,
    input: ArticleDraftMutationInput
  ) => Promise<DatabaseOperationResult<ManagedArticleItem>>;
  onToggleDraftStatus: (
    draft: ManagedArticleItem
  ) => Promise<DatabaseOperationResult<ManagedArticleItem>>;
  onDeleteDraft: (id: string) => Promise<DatabaseOperationResult<void>>;
  onNavigatePublic: (page: PageSlug) => void;
}

export function ContentManagerSection({
  localDrafts,
  archivedBaselineArticles = [],
  dbStatus,
  isLoading,
  dbError,
  onCreateDraft,
  onUpdateDraft,
  onToggleDraftStatus,
  onDeleteDraft,
  onNavigatePublic,
}: ContentManagerProps) {
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState(PRODUCT_CATEGORIES[0]?.title || 'Credit Cards');
  const [previewBaselineArticle, setPreviewBaselineArticle] = useState<BlogArticle | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [busyDraftId, setBusyDraftId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [editingDraft, setEditingDraft] = useState<ManagedArticleItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState(PRODUCT_CATEGORIES[0]?.title || 'Credit Cards');
  const [editSummary, setEditSummary] = useState('');
  const [editBodyMarkdown, setEditBodyMarkdown] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [confirmPublishDraft, setConfirmPublishDraft] = useState<ManagedArticleItem | null>(null);

  const validCategories = useMemo(() => PRODUCT_CATEGORIES.map((c) => c.title), []);

  const handleAddDraft = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessMessage(null);

    const validation = validateAndSanitizeArticleDraftInput(
      {
        title: newTitle,
        categoryLabel: newCategory,
      },
      validCategories
    );

    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }

    setIsSaving(true);
    const res = await onCreateDraft({
      title: validation.sanitized.title,
      categoryLabel: validation.sanitized.categoryLabel,
      summary: validation.sanitized.summary,
      bodyMarkdown: validation.sanitized.bodyMarkdown,
    });
    setIsSaving(false);

    if (!res.ok || !res.data) {
      setFormError(res.error || 'Unable to save draft. Please try again.');
      return;
    }

    setNewTitle('');
    const storageLabel =
      res.storageMode === 'firestore'
        ? 'Firestore (articles)'
        : 'local browser storage';
    setSuccessMessage(
      `Draft "${res.data.title}" (${res.data.categoryLabel}) saved to ${storageLabel} as Draft.`
    );
  };

  const executeToggleStatus = async (draft: ManagedArticleItem) => {
    setFormError(null);
    setSuccessMessage(null);
    setBusyDraftId(draft.id);
    const res = await onToggleDraftStatus(draft);
    setBusyDraftId(null);

    if (!res.ok || !res.data) {
      setFormError(res.error || 'Unable to update draft status.');
      return;
    }
    setSuccessMessage(
      `Updated "${draft.title}" workspace status to ${res.data.status}.`
    );
  };

  const handleToggleStatus = async (draft: ManagedArticleItem) => {
    if (draft.status === 'Draft') {
      setConfirmPublishDraft(draft);
      return;
    }
    await executeToggleStatus(draft);
  };

  const handleDeleteDraft = async (draft: ManagedArticleItem) => {
    setFormError(null);
    setSuccessMessage(null);
    setBusyDraftId(draft.id);
    const res = await onDeleteDraft(draft.id);
    setBusyDraftId(null);

    if (!res.ok) {
      setFormError(res.error || 'Unable to delete draft.');
      return;
    }
    const storageLabel =
      res.storageMode === 'firestore'
        ? 'Firestore'
        : 'local browser storage';
    setSuccessMessage(`Deleted draft "${draft.title}" from ${storageLabel}.`);
  };

  const openEditModal = (draft: ManagedArticleItem) => {
    setEditError(null);
    setEditingDraft(draft);
    setEditTitle(draft.title);
    setEditCategory(
      validCategories.includes(draft.categoryLabel)
        ? draft.categoryLabel
        : validCategories[0] || draft.categoryLabel
    );
    setEditSummary(draft.summary);
    setEditBodyMarkdown(draft.bodyMarkdown ?? draft.summary);
  };

  const closeEditModal = () => {
    if (isUpdating) return;
    setEditingDraft(null);
    setEditError(null);
  };

  const handleSaveEditDraft = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingDraft) return;
    setEditError(null);
    setFormError(null);
    setSuccessMessage(null);

    const validation = validateAndSanitizeArticleDraftInput(
      {
        title: editTitle,
        categoryLabel: editCategory,
        summary: editSummary,
        bodyMarkdown: editBodyMarkdown,
      },
      validCategories
    );

    if (!validation.ok) {
      setEditError(validation.error);
      return;
    }

    setIsUpdating(true);
    const res = await onUpdateDraft(editingDraft.id, {
      title: validation.sanitized.title,
      categoryLabel: validation.sanitized.categoryLabel,
      summary: validation.sanitized.summary,
      bodyMarkdown: validation.sanitized.bodyMarkdown,
    });
    setIsUpdating(false);

    if (!res.ok || !res.data) {
      setEditError(res.error || 'Unable to update draft. Please try again.');
      return;
    }

    setEditingDraft(null);
    const storageLabel =
      res.storageMode === 'firestore'
        ? 'Firestore (articles)'
        : 'local browser storage';
    setSuccessMessage(
      `Updated draft "${res.data.title}" (${res.data.categoryLabel}) in ${storageLabel}. Status remains ${res.data.status}.`
    );
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleAddDraft}
        noValidate
        className="fintech-card p-5 space-y-3"
      >
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
          <div className="flex-1">
            <label
              htmlFor="cm-title"
              className="block text-xs font-semibold text-[#10243A] mb-1.5"
            >
              Quick Local Article Draft Title
            </label>
            <input
              id="cm-title"
              type="text"
              maxLength={ARTICLE_FIELD_LIMITS.titleMax}
              value={newTitle}
              onChange={(e) => {
                setNewTitle(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="e.g., How High-Yield Savings APYs Compound Monthly"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
            />
          </div>

          <div className="sm:w-52">
            <label
              htmlFor="cm-category"
              className="block text-xs font-semibold text-[#10243A] mb-1.5"
            >
              Category
            </label>
            <select
              id="cm-category"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
            >
              {PRODUCT_CATEGORIES.map((c) => (
                <option key={c.slug} value={c.title}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{isSaving ? 'Saving...' : 'Add Local Draft'}</span>
          </button>
        </div>

        <p className="text-xs text-slate-500">
          {dbStatus.canPersistToCloud
            ? 'New drafts save directly to your owner-only Firestore articles collection as Draft and are never published to the public blog automatically.'
            : 'New drafts save in local browser storage as Draft and are never published automatically.'}
        </p>

        {formError && (
          <div
            role="alert"
            className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-start gap-2 text-xs font-medium text-rose-800"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}
      </form>

      {dbError && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-800"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{dbError}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="bg-[#059669]/[0.07] border border-[#059669]/30 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-[#10243A]"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" aria-hidden="true" />
            <span>{successMessage}</span>
          </span>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            aria-label="Dismiss message"
            className="text-slate-500 hover:text-[#10243A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="fintech-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#10243A]">
              Workspace Drafts &amp; Private Archived Baseline
            </h2>
            <p className="text-xs text-slate-500">
              {archivedBaselineArticles.length} archived baseline guides (hidden from public) ·{' '}
              {localDrafts.length}{' '}
              {dbStatus.canPersistToCloud ? 'Firestore workspace drafts' : 'local browser drafts'}
              {isLoading ? ' · Loading drafts...' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigatePublic('blog')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#059669] hover:underline cursor-pointer"
          >
            <span>View Public Blog</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] uppercase tracking-wider font-semibold text-slate-500">
                <th className="py-3 px-6">Title</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Source</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {localDrafts.map((draft) => {
                const isBusy = busyDraftId === draft.id;
                return (
                  <tr key={draft.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-6 font-medium text-[#10243A]">{draft.title}</td>
                    <td className="py-3 px-4 text-slate-600">{draft.categoryLabel}</td>
                    <td className="py-3 px-4 text-xs text-slate-500">
                      {dbStatus.canPersistToCloud ? 'Firestore Draft' : 'Local Draft'}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleStatus(draft)}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                          draft.status === 'Published'
                            ? 'bg-[#059669]/10 text-[#059669]'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {draft.status}
                      </button>
                    </td>
                    <td className="py-3 px-6 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openEditModal(draft)}
                          aria-label={`Edit draft ${draft.title}`}
                          title="Edit Draft"
                          className="p-1.5 rounded-md text-slate-500 hover:text-[#059669] hover:bg-[#059669]/10 disabled:opacity-50 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteDraft(draft)}
                          aria-label={`Delete draft ${draft.title}`}
                          title="Delete Draft"
                          className="p-1.5 rounded-md text-slate-500 hover:text-rose-700 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {archivedBaselineArticles.map((article) => (
                <tr key={article.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-6 font-medium text-[#10243A]">{article.title}</td>
                  <td className="py-3 px-4 text-slate-600">{article.categoryLabel}</td>
                  <td className="py-3 px-4 text-xs text-slate-500">Archived Baseline (Private)</td>
                  <td className="py-3 px-4">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-600">
                      Hidden from Public
                    </span>
                  </td>
                  <td className="py-3 px-6 text-right">
                    <button
                      type="button"
                      onClick={() => setPreviewBaselineArticle(article)}
                      className="text-xs font-semibold text-[#059669] hover:underline cursor-pointer"
                    >
                      Read Privately
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {previewBaselineArticle && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="private-baseline-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A1829]/65 backdrop-blur-xs"
          onClick={() => setPreviewBaselineArticle(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-xl p-6 sm:p-8 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="space-y-1">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-700">
                  Owner Private Archive · Hidden from Public Website &amp; Search
                </span>
                <h2
                  id="private-baseline-modal-title"
                  className="font-display text-xl font-bold text-[#10243A]"
                >
                  {previewBaselineArticle.title}
                </h2>
                <p className="text-xs text-slate-500">
                  {previewBaselineArticle.categoryLabel} · {previewBaselineArticle.readTime} ·{' '}
                  {previewBaselineArticle.authorName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewBaselineArticle(null)}
                aria-label="Close private article preview"
                className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm font-medium text-[#10243A] leading-relaxed">
              {previewBaselineArticle.excerpt}
            </p>

            {previewBaselineArticle.structuredSections &&
            previewBaselineArticle.structuredSections.length > 0 ? (
              <div className="space-y-5">
                {previewBaselineArticle.structuredSections.map((sec) => (
                  <div key={sec.heading} className="space-y-2">
                    <h3 className="font-display text-base font-bold text-[#10243A]">
                      {sec.heading}
                    </h3>
                    {sec.paragraphs.map((p, idx) => (
                      <p key={idx} className="text-sm text-slate-700 leading-relaxed">
                        {p}
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {previewBaselineArticle.contentParagraphs.map((p, idx) => (
                  <p key={idx} className="text-sm text-slate-700 leading-relaxed">
                    {p}
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {editingDraft && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-draft-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A1829]/65 backdrop-blur-xs"
          onClick={closeEditModal}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl p-6 sm:p-8 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="edit-draft-modal-title"
                  className="font-display text-xl font-bold text-[#10243A]"
                >
                  Edit Article Draft
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {dbStatus.canPersistToCloud
                    ? 'Saves changes to your existing Firestore articles document (preserving ID, ownerId, createdAt, and status).'
                    : 'Saves changes to local browser storage (preserving ID and status).'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditModal}
                disabled={isUpdating}
                aria-label="Close edit draft modal"
                className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditDraft} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="edit-draft-title"
                  className="block text-xs font-semibold text-[#10243A] mb-1.5"
                >
                  Article Title
                </label>
                <input
                  id="edit-draft-title"
                  type="text"
                  maxLength={ARTICLE_FIELD_LIMITS.titleMax}
                  value={editTitle}
                  onChange={(e) => {
                    setEditTitle(e.target.value);
                    if (editError) setEditError(null);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-draft-category"
                  className="block text-xs font-semibold text-[#10243A] mb-1.5"
                >
                  Category
                </label>
                <select
                  id="edit-draft-category"
                  value={editCategory}
                  onChange={(e) => {
                    setEditCategory(e.target.value);
                    if (editError) setEditError(null);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                >
                  {PRODUCT_CATEGORIES.map((c) => (
                    <option key={c.slug} value={c.title}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="edit-draft-summary"
                    className="block text-xs font-semibold text-[#10243A]"
                  >
                    Summary
                  </label>
                  <span className="text-[11px] text-slate-400">
                    {editSummary.length}/{ARTICLE_FIELD_LIMITS.summaryMax}
                  </span>
                </div>
                <textarea
                  id="edit-draft-summary"
                  rows={3}
                  maxLength={ARTICLE_FIELD_LIMITS.summaryMax}
                  value={editSummary}
                  onChange={(e) => {
                    setEditSummary(e.target.value);
                    if (editError) setEditError(null);
                  }}
                  placeholder="Brief editorial summary of the article draft..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="edit-draft-body"
                    className="block text-xs font-semibold text-[#10243A]"
                  >
                    Body Markdown
                  </label>
                  <span className="text-[11px] text-slate-400">
                    {editBodyMarkdown.length}/{ARTICLE_FIELD_LIMITS.bodyMarkdownMax}
                  </span>
                </div>
                <textarea
                  id="edit-draft-body"
                  rows={8}
                  maxLength={ARTICLE_FIELD_LIMITS.bodyMarkdownMax}
                  value={editBodyMarkdown}
                  onChange={(e) => {
                    setEditBodyMarkdown(e.target.value);
                    if (editError) setEditError(null);
                  }}
                  placeholder="Write or refine the draft Markdown body..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] font-sans leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                />
              </div>

              <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600">
                Drafts are never published to the public blog automatically. Current status:{' '}
                <span className="font-semibold text-[#10243A]">{editingDraft.status}</span>.
              </div>

              {editError && (
                <div
                  role="alert"
                  className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-start gap-2 text-xs font-medium text-rose-800"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{editError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeEditModal}
                  disabled={isUpdating}
                  className="px-4 py-2 rounded-lg border border-slate-200 hover:border-slate-300 text-xs sm:text-sm font-semibold text-slate-700 disabled:opacity-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="px-5 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  {isUpdating ? 'Saving Changes...' : 'Save Draft Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PublishConfirmModal
        details={
          confirmPublishDraft
            ? {
                title: confirmPublishDraft.title,
                categoryLabel: confirmPublishDraft.categoryLabel,
                sourceLabel: dbStatus.canPersistToCloud
                  ? 'Firestore Workspace Article'
                  : 'Local Workspace Draft',
                windowNote:
                  'Confirming updates this workspace article record status from Draft to Published.',
                confirmLabel: 'Confirm & Mark Published',
                isLoading: busyDraftId === confirmPublishDraft.id,
              }
            : null
        }
        onCancel={() => setConfirmPublishDraft(null)}
        onConfirm={() => {
          const target = confirmPublishDraft;
          setConfirmPublishDraft(null);
          if (target) {
            void executeToggleStatus(target);
          }
        }}
      />
    </div>
  );
}

/* 4. Marketing Calendar */
interface MarketingCalendarProps {
  tasks: CalendarTask[];
  dbStatus: DatabaseRuntimeStatus;
  isLoading: boolean;
  dbError: string | null;
  onCreateTask: (
    input: CalendarTaskMutationInput
  ) => Promise<DatabaseOperationResult<CalendarTask>>;
  onCycleTaskStatus: (
    task: CalendarTask
  ) => Promise<DatabaseOperationResult<CalendarTask>>;
  onDeleteTask: (task: CalendarTask) => Promise<DatabaseOperationResult<void>>;
}

export function MarketingCalendarSection({
  tasks,
  dbStatus,
  isLoading,
  dbError,
  onCreateTask,
  onCycleTaskStatus,
  onDeleteTask,
}: MarketingCalendarProps) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('2026-12-20');
  const [channel, setChannel] = useState<CalendarTask['channel']>('Blog');
  const [isSaving, setIsSaving] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleAddTask = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessMessage(null);

    const validation = validateAndSanitizeCalendarTaskInput({
      title,
      date,
      channel,
    });

    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }

    setIsSaving(true);
    const res = await onCreateTask({
      title: validation.sanitized.title,
      date: validation.sanitized.date,
      channel: validation.sanitized.channel,
    });
    setIsSaving(false);

    if (!res.ok || !res.data) {
      setFormError(res.error || 'Unable to save calendar task. Please try again.');
      return;
    }

    setTitle('');
    setSuccessMessage(
      `Task "${res.data.title}" (${res.data.channel} · ${res.data.date}) saved to Firestore.`
    );
  };

  const handleCycleStatus = async (task: CalendarTask) => {
    setFormError(null);
    setSuccessMessage(null);
    setBusyTaskId(task.id);
    const res = await onCycleTaskStatus(task);
    setBusyTaskId(null);

    if (!res.ok || !res.data) {
      setFormError(res.error || 'Unable to update task status.');
      return;
    }

    setSuccessMessage(`Updated "${task.title}" status to ${res.data.status}.`);
  };

  const handleDeleteTask = async (task: CalendarTask) => {
    setFormError(null);
    setSuccessMessage(null);
    setBusyTaskId(task.id);
    const res = await onDeleteTask(task);
    setBusyTaskId(null);

    if (!res.ok) {
      setFormError(res.error || 'Unable to remove calendar task.');
      return;
    }

    setSuccessMessage(`Removed task "${task.title}".`);
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleAddTask}
        noValidate
        className="fintech-card p-5 space-y-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-5">
            <label htmlFor="cal-title" className="block text-xs font-semibold text-[#10243A] mb-1.5">
              Schedule Milestone
            </label>
            <input
              id="cal-title"
              type="text"
              maxLength={CALENDAR_TASK_FIELD_LIMITS.titleMax}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="e.g., Audit Auto Loans comparison checklist"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="cal-date" className="block text-xs font-semibold text-[#10243A] mb-1.5">
              Target Date
            </label>
            <input
              id="cal-date"
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                if (formError) setFormError(null);
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="cal-channel" className="block text-xs font-semibold text-[#10243A] mb-1.5">
              Channel
            </label>
            <select
              id="cal-channel"
              value={channel}
              onChange={(e) => {
                setChannel(e.target.value as CalendarTask['channel']);
                if (formError) setFormError(null);
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
            >
              {VALID_CALENDAR_CHANNELS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={isSaving}
              className="w-full py-2 px-4 rounded-lg bg-[#059669] hover:bg-[#047857] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              {isSaving ? 'Saving...' : 'Add Task'}
            </button>
          </div>
        </div>

        <p className="text-xs text-slate-500">
          {dbStatus.canPersistToCloud
            ? 'New tasks are validated and saved directly to your owner-only Firestore database while preserving existing calendar tasks.'
            : 'Firestore database connection requires a signed-in verified owner account.'}
        </p>

        {formError && (
          <div
            role="alert"
            className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-start gap-2 text-xs font-medium text-rose-800"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}
      </form>

      {dbError && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-800"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{dbError}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="bg-[#059669]/[0.07] border border-[#059669]/30 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-[#10243A]"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" aria-hidden="true" />
            <span>{successMessage}</span>
          </span>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            aria-label="Dismiss message"
            className="text-slate-500 hover:text-[#10243A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="fintech-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-slate-600">
            Scheduled Tasks ({tasks.length}){isLoading ? ' · Refreshing...' : ''}
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {tasks.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No calendar tasks scheduled yet. Add your first task above.
            </div>
          ) : (
            tasks.map((task) => {
              const isBusy = busyTaskId === task.id;
              return (
                <div
                  key={task.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono tabular-nums font-semibold text-[#10243A]">
                        {task.date}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{task.channel}</span>
                    </div>
                    <p className="font-medium text-sm text-[#10243A]">{task.title}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleCycleStatus(task)}
                      className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                        task.status === 'Completed'
                          ? 'bg-[#059669]/10 text-[#059669]'
                          : task.status === 'Ready'
                          ? 'bg-[#10243A] text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {task.status}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDeleteTask(task)}
                      aria-label={`Remove ${task.title}`}
                      className="p-1.5 text-slate-400 hover:text-rose-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

/* 5. Social Media Campaigns */
interface SocialCampaignsProps {
  campaigns: SocialCampaign[];
  dbStatus: DatabaseRuntimeStatus;
  isLoading: boolean;
  dbError: string | null;
  onCreateCampaign: (
    input: CampaignMutationInput
  ) => Promise<DatabaseOperationResult<SocialCampaign>>;
  onUpdateCampaign: (
    id: string,
    input: CampaignMutationInput
  ) => Promise<DatabaseOperationResult<SocialCampaign>>;
  onCycleCampaignStatus: (
    campaign: SocialCampaign
  ) => Promise<DatabaseOperationResult<SocialCampaign>>;
  onDeleteCampaign: (campaign: SocialCampaign) => Promise<DatabaseOperationResult<void>>;
}

export function SocialCampaignsSection({
  campaigns,
  dbStatus,
  isLoading,
  dbError,
  onCreateCampaign,
  onUpdateCampaign,
  onCycleCampaignStatus,
  onDeleteCampaign,
}: SocialCampaignsProps) {
  const categoryOptions = useMemo(
    () => ['General Finance', ...PRODUCT_CATEGORIES.map((c) => c.title)],
    []
  );

  const [title, setTitle] = useState('');
  const [platform, setPlatform] = useState<SocialCampaign['platform']>('LinkedIn');
  const [targetCategory, setTargetCategory] = useState('General Finance');
  const [scheduledDate, setScheduledDate] = useState('2026-12-22');
  const [apiNotice, setApiNotice] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [busyCampaignId, setBusyCampaignId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [editingCampaign, setEditingCampaign] = useState<SocialCampaign | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editPlatform, setEditPlatform] = useState<SocialCampaign['platform']>('LinkedIn');
  const [editTargetCategory, setEditTargetCategory] = useState('General Finance');
  const [editScheduledDate, setEditScheduledDate] = useState('2026-12-22');
  const [editStatus, setEditStatus] = useState<CampaignDoc['status']>('Draft');
  const [editError, setEditError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const handleAddCampaign = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessMessage(null);

    const validation = validateAndSanitizeCampaignInput({
      platform,
      title,
      targetCategory,
      scheduledDate,
      status: 'Draft',
    });

    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }

    setIsSaving(true);
    const res = await onCreateCampaign(validation.sanitized);
    setIsSaving(false);

    if (!res.ok || !res.data) {
      setFormError(res.error || 'Unable to save campaign draft. Please try again.');
      return;
    }

    setTitle('');
    setSuccessMessage(
      `Campaign "${res.data.title}" (${res.data.platform} · ${res.data.scheduledDate}) saved to Firestore.`
    );
  };

  const handleCycleStatus = async (camp: SocialCampaign) => {
    setFormError(null);
    setSuccessMessage(null);
    setBusyCampaignId(camp.id);
    const res = await onCycleCampaignStatus(camp);
    setBusyCampaignId(null);

    if (!res.ok || !res.data) {
      setFormError(res.error || 'Unable to update campaign status.');
      return;
    }

    setSuccessMessage(`Updated "${camp.title}" status to ${res.data.status}.`);
  };

  const handleDeleteCampaign = async (camp: SocialCampaign) => {
    setFormError(null);
    setSuccessMessage(null);
    setBusyCampaignId(camp.id);
    const res = await onDeleteCampaign(camp);
    setBusyCampaignId(null);

    if (!res.ok) {
      setFormError(res.error || 'Unable to delete campaign.');
      return;
    }

    setSuccessMessage(`Deleted campaign "${camp.title}".`);
  };

  const openEditModal = (camp: SocialCampaign) => {
    setEditError(null);
    setEditingCampaign(camp);
    setEditTitle(camp.title);
    setEditPlatform(camp.platform);
    setEditTargetCategory(camp.targetCategory || 'General Finance');
    setEditScheduledDate(camp.scheduledDate || '2026-12-22');
    setEditStatus(camp.status === 'Queued (Local)' ? 'Queued' : camp.status);
  };

  const closeEditModal = () => {
    if (isUpdating) return;
    setEditingCampaign(null);
    setEditError(null);
  };

  const handleSaveEditCampaign = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingCampaign) return;
    setEditError(null);
    setFormError(null);
    setSuccessMessage(null);

    const validation = validateAndSanitizeCampaignInput({
      platform: editPlatform,
      title: editTitle,
      targetCategory: editTargetCategory,
      scheduledDate: editScheduledDate,
      status: editStatus,
    });

    if (!validation.ok) {
      setEditError(validation.error);
      return;
    }

    setIsUpdating(true);
    const res = await onUpdateCampaign(editingCampaign.id, validation.sanitized);
    setIsUpdating(false);

    if (!res.ok || !res.data) {
      setEditError(res.error || 'Unable to update campaign. Please try again.');
      return;
    }

    setEditingCampaign(null);
    setSuccessMessage(
      `Updated campaign "${res.data.title}" (${res.data.platform} · ${res.data.status}).`
    );
  };

  return (
    <div className="space-y-6">
      <div className="fintech-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 text-xs sm:text-sm text-slate-600">
          <Info className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            {dbStatus.canPersistToCloud
              ? 'Social platform publishing APIs are not connected yet. Campaign records below are saved directly to your owner-only Firestore database.'
              : 'Social platform publishing APIs are not connected yet. Sign in with your verified owner Firebase account to save campaigns to Firestore.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            setApiNotice(
              'Social account OAuth integrations (LinkedIn, X, YouTube Shorts, Facebook) are not connected yet. You can create, edit, schedule, and manage campaign records in Firestore below.'
            )
          }
          className="px-4 py-2 rounded-lg border border-slate-300 hover:border-[#10243A] text-xs font-semibold text-[#10243A] whitespace-nowrap cursor-pointer"
        >
          Connect Social Account
        </button>
      </div>

      {apiNotice && (
        <div
          role="status"
          className="bg-[#10243A] text-white rounded-xl px-5 py-3 text-xs sm:text-sm flex items-center justify-between gap-4"
        >
          <span>{apiNotice}</span>
          <button
            type="button"
            onClick={() => setApiNotice(null)}
            className="text-xs font-semibold text-[#34D399] hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <form
        onSubmit={handleAddCampaign}
        noValidate
        className="fintech-card p-5 space-y-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-5">
            <label htmlFor="soc-title" className="block text-xs font-semibold text-[#10243A] mb-1.5">
              Campaign Post Concept
            </label>
            <input
              id="soc-title"
              type="text"
              maxLength={CAMPAIGN_FIELD_LIMITS.titleMax}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="e.g., 3 Questions to Ask Before Refinancing an Auto Loan"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
            />
          </div>
          <div className="sm:col-span-2">
            <label
              htmlFor="soc-platform"
              className="block text-xs font-semibold text-[#10243A] mb-1.5"
            >
              Platform
            </label>
            <select
              id="soc-platform"
              value={platform}
              onChange={(e) => {
                setPlatform(e.target.value as SocialCampaign['platform']);
                if (formError) setFormError(null);
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
            >
              {VALID_CAMPAIGN_PLATFORMS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label
              htmlFor="soc-category"
              className="block text-xs font-semibold text-[#10243A] mb-1.5"
            >
              Category
            </label>
            <select
              id="soc-category"
              value={targetCategory}
              onChange={(e) => {
                setTargetCategory(e.target.value);
                if (formError) setFormError(null);
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
            >
              {categoryOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label
              htmlFor="soc-date"
              className="block text-xs font-semibold text-[#10243A] mb-1.5"
            >
              Scheduled Date
            </label>
            <input
              id="soc-date"
              type="date"
              value={scheduledDate}
              onChange={(e) => {
                setScheduledDate(e.target.value);
                if (formError) setFormError(null);
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
            />
          </div>
          <div className="sm:col-span-1">
            <button
              type="submit"
              disabled={isSaving}
              className="w-full px-3 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
            >
              {isSaving ? 'Saving...' : 'Save Draft'}
            </button>
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-start gap-2 text-xs font-medium text-rose-800"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}
      </form>

      {dbError && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-800"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{dbError}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="bg-[#059669]/[0.07] border border-[#059669]/30 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-[#10243A]"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" aria-hidden="true" />
            <span>{successMessage}</span>
          </span>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            aria-label="Dismiss message"
            className="text-slate-500 hover:text-[#10243A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="fintech-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-slate-600">
            Campaigns ({campaigns.length}){isLoading ? ' · Refreshing...' : ''}
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {campaigns.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No social campaigns saved yet. Add your first campaign above.
            </div>
          ) : (
            campaigns.map((camp) => {
              const isBusy = busyCampaignId === camp.id;
              return (
                <div
                  key={camp.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-[#059669]">{camp.platform}</span>
                      <span aria-hidden="true">·</span>
                      <span>{camp.targetCategory}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{camp.scheduledDate}</span>
                    </div>
                    <p className="text-sm font-semibold text-[#10243A]">{camp.title}</p>
                  </div>

                  <div className="flex items-center gap-2 self-start sm:self-auto">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleCycleStatus(camp)}
                      title="Click to cycle campaign status"
                      className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                        camp.status === 'Completed'
                          ? 'bg-[#059669]/10 text-[#059669]'
                          : camp.status === 'Queued' || camp.status === 'Queued (Local)'
                          ? 'bg-[#10243A] text-white'
                          : camp.status === 'Paused'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {camp.status}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditModal(camp)}
                      aria-label={`Edit campaign ${camp.title}`}
                      title="Edit Campaign"
                      className="p-1.5 rounded-md text-slate-400 hover:text-[#059669] hover:bg-[#059669]/10 disabled:opacity-50 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDeleteCampaign(camp)}
                      aria-label={`Delete campaign ${camp.title}`}
                      title="Delete Campaign"
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-700 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {editingCampaign && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-campaign-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A1829]/65 backdrop-blur-xs"
          onClick={closeEditModal}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-xl p-6 sm:p-8 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="edit-campaign-modal-title"
                  className="font-display text-xl font-bold text-[#10243A]"
                >
                  Edit Social Campaign
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {dbStatus.canPersistToCloud
                    ? 'Updates this campaign record in Firestore while preserving ID, ownerId, and createdAt.'
                    : 'Updates this campaign record locally.'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditModal}
                disabled={isUpdating}
                aria-label="Close edit campaign modal"
                className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditCampaign} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="edit-campaign-title"
                  className="block text-xs font-semibold text-[#10243A] mb-1.5"
                >
                  Campaign Post Concept
                </label>
                <input
                  id="edit-campaign-title"
                  type="text"
                  maxLength={CAMPAIGN_FIELD_LIMITS.titleMax}
                  value={editTitle}
                  onChange={(e) => {
                    setEditTitle(e.target.value);
                    if (editError) setEditError(null);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="edit-campaign-platform"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Platform
                  </label>
                  <select
                    id="edit-campaign-platform"
                    value={editPlatform}
                    onChange={(e) => {
                      setEditPlatform(e.target.value as SocialCampaign['platform']);
                      if (editError) setEditError(null);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  >
                    {VALID_CAMPAIGN_PLATFORMS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="edit-campaign-category"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Target Category
                  </label>
                  <select
                    id="edit-campaign-category"
                    value={editTargetCategory}
                    onChange={(e) => {
                      setEditTargetCategory(e.target.value);
                      if (editError) setEditError(null);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  >
                    {!categoryOptions.includes(editTargetCategory) && editTargetCategory && (
                      <option value={editTargetCategory}>{editTargetCategory}</option>
                    )}
                    {categoryOptions.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="edit-campaign-date"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Scheduled Date
                  </label>
                  <input
                    id="edit-campaign-date"
                    type="date"
                    value={editScheduledDate}
                    onChange={(e) => {
                      setEditScheduledDate(e.target.value);
                      if (editError) setEditError(null);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="edit-campaign-status"
                    className="block text-xs font-semibold text-[#10243A] mb-1.5"
                  >
                    Status
                  </label>
                  <select
                    id="edit-campaign-status"
                    value={editStatus}
                    onChange={(e) => {
                      setEditStatus(e.target.value as CampaignDoc['status']);
                      if (editError) setEditError(null);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-[#10243A] bg-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 focus:border-[#059669]"
                  >
                    {VALID_CAMPAIGN_STATUSES.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {editError && (
                <div
                  role="alert"
                  className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-start gap-2 text-xs font-medium text-rose-800"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{editError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeEditModal}
                  disabled={isUpdating}
                  className="px-4 py-2 rounded-lg border border-slate-200 hover:border-slate-300 text-xs sm:text-sm font-semibold text-slate-700 disabled:opacity-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="px-5 py-2 rounded-lg bg-[#059669] hover:bg-[#047857] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  {isUpdating ? 'Saving Changes...' : 'Save Campaign Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
