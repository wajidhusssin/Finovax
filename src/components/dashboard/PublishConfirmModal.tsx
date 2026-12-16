import { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Clock, ShieldAlert, X } from 'lucide-react';

export interface PublishConfirmDetails {
  actionEyebrow?: string;
  title: string;
  categoryLabel: string;
  slug?: string;
  sourceLabel: string;
  willConsumeAiQuota?: boolean;
  quotaNote?: string;
  weeklyAiUsed?: number;
  weeklyAiLimit?: number;
  qualityScore?: number;
  minQualityScore?: number;
  riskLevel?: 'low' | 'medium' | 'high';
  blockingIssues?: string[];
  blockPublishOnQuality?: boolean;
  warnings?: string[];
  offerWarning?: string | null;
  offerSummary?: string | null;
  windowNote: string;
  confirmLabel?: string;
  isLoading?: boolean;
}

interface PublishConfirmModalProps {
  details: PublishConfirmDetails | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function PublishConfirmModal({
  details,
  onCancel,
  onConfirm,
}: PublishConfirmModalProps) {
  useEffect(() => {
    if (!details) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !details.isLoading) {
        onCancel();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [details, onCancel]);

  if (!details) return null;

  const hasBlockingIssues = (details.blockingIssues?.length ?? 0) > 0;
  const minScore = details.minQualityScore ?? 85;
  const belowMinScore =
    typeof details.qualityScore === 'number' &&
    Boolean(details.willConsumeAiQuota) &&
    details.qualityScore < minScore;
  const blockedByQuality = Boolean(details.blockPublishOnQuality || hasBlockingIssues || belowMinScore);
  const hasWarnings = (details.warnings?.length ?? 0) > 0;
  const quotaExhausted =
    Boolean(details.willConsumeAiQuota) &&
    typeof details.weeklyAiUsed === 'number' &&
    typeof details.weeklyAiLimit === 'number' &&
    details.weeklyAiUsed >= details.weeklyAiLimit;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="publish-confirm-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1220]/80 backdrop-blur-xs"
      onClick={() => {
        if (!details.isLoading) onCancel();
      }}
    >
      <div
        className="bg-[#151F30] border border-[#263449] rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#263449] pb-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#10B981]">
              {details.actionEyebrow || 'Confirm Publish Action'}
            </p>
            <h2
              id="publish-confirm-modal-title"
              className="font-display text-lg font-bold text-white leading-snug"
            >
              {details.title}
            </h2>
            <p className="text-xs text-[#94A3B8]">
              {details.categoryLabel}
              {details.slug ? ` · /blog/${details.slug}` : ''} · {details.sourceLabel}
            </p>
          </div>
          <button
            type="button"
            disabled={details.isLoading}
            onClick={onCancel}
            aria-label="Cancel publish confirmation"
            className="p-2 rounded-lg border border-[#263449] text-slate-300 hover:text-white disabled:opacity-50 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div className="rounded-xl border border-[#263449] bg-[#1C293B] p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#94A3B8] inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                <span>Visibility &amp; Retention Policy</span>
              </span>
              <span className="font-semibold text-white">10-Day Public Window</span>
            </div>
            <p className="text-slate-300 leading-relaxed">{details.windowNote}</p>
          </div>

          {(typeof details.qualityScore === 'number' ||
            typeof details.weeklyAiUsed === 'number') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {typeof details.qualityScore === 'number' && (
                <div className="rounded-xl border border-[#263449] bg-[#1C293B] p-3.5 space-y-1">
                  <p className="text-[11px] text-[#94A3B8]">Quality &amp; Safety Gate</p>
                  <p className="font-display text-base font-bold text-white tabular-nums">
                    {details.qualityScore} / 100
                    {details.riskLevel ? ` (${details.riskLevel} risk)` : ''}
                  </p>
                </div>
              )}

              {typeof details.weeklyAiUsed === 'number' &&
                typeof details.weeklyAiLimit === 'number' && (
                  <div className="rounded-xl border border-[#263449] bg-[#1C293B] p-3.5 space-y-1">
                    <p className="text-[11px] text-[#94A3B8]">Weekly AI Quota</p>
                    <p className="font-display text-base font-bold text-white tabular-nums">
                      {details.weeklyAiUsed} / {details.weeklyAiLimit} used{' '}
                      {details.quotaNote ??
                        (details.willConsumeAiQuota ? '→ +1 on publish' : '(Exempt)')}
                    </p>
                  </div>
                )}
            </div>
          )}

          {details.offerSummary && (
            <div className="rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 p-3.5 space-y-1">
              <p className="font-semibold text-[#10B981]">Attached Affiliate Offer &amp; FTC Disclosure</p>
              <p className="text-slate-200">{details.offerSummary}</p>
            </div>
          )}

          {details.offerWarning && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 p-3.5 flex items-start gap-2.5 text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{details.offerWarning}</span>
            </div>
          )}

          {quotaExhausted && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3.5 flex items-start gap-2.5 text-rose-200"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Weekly AI publishing quota ({details.weeklyAiUsed}/{details.weeklyAiLimit}) is already reached for this ISO week. Publishing this AI article is blocked until the next week begins, though Manual Publisher remains exempt.
              </span>
            </div>
          )}

          {blockedByQuality && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 space-y-2 text-rose-200"
            >
              <div className="flex items-center gap-2 font-semibold text-rose-300">
                <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Publishing Blocked: Resolve Quality &amp; Validation Issues First
                </span>
              </div>
              {belowMinScore && !hasBlockingIssues && (
                <p>
                  AI quality score ({details.qualityScore}/100) is below the required minimum of {minScore}/100. Edit the draft to meet editorial quality standards before publishing.
                </p>
              )}
              {hasBlockingIssues && (
                <ul className="list-disc list-inside space-y-1">
                  {details.blockingIssues!.map((issue, idx) => (
                    <li key={idx}>{issue}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {hasWarnings && !blockedByQuality && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 p-4 space-y-1.5 text-amber-200">
              <div className="flex items-center gap-2 font-semibold text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Editorial Review Notes</span>
              </div>
              <ul className="list-disc list-inside space-y-1">
                {details.warnings!.map((warning, idx) => (
                  <li key={idx}>{warning}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-[#263449]">
          <button
            type="button"
            disabled={details.isLoading}
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-[#263449] bg-[#1C293B] hover:border-slate-500 text-xs sm:text-sm font-semibold text-slate-200 disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={details.isLoading || quotaExhausted || blockedByQuality}
            onClick={onConfirm}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-white text-xs sm:text-sm font-semibold disabled:opacity-50 cursor-pointer shadow-xs bg-[#10B981] hover:bg-[#059669]"
          >
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            <span>
              {details.isLoading
                ? 'Working...'
                : blockedByQuality
                ? 'Resolve Issues Before Publishing'
                : details.confirmLabel || 'Confirm & Publish Live'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
