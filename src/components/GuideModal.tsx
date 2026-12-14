import { useEffect } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import { FinancialGuide, ProductCategorySlug } from '../types';

interface GuideModalProps {
  guide: FinancialGuide | null;
  onClose: () => void;
  onNavigateCategory: (slug: ProductCategorySlug) => void;
}

export function GuideModal({ guide, onClose, onNavigateCategory }: GuideModalProps) {
  useEffect(() => {
    if (!guide) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [guide, onClose]);

  if (!guide) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1220]/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-[#151F30] rounded-2xl border border-[#263449] max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-[0_24px_60px_rgba(0,0,0,0.6)] text-[#F8FAFC]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative h-52 sm:h-64 bg-[#0A101C] overflow-hidden">
          <img
            src={guide.imagePath}
            alt={guide.imageAlt}
            width={800}
            height={600}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-90"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-[#151F30]/90 text-white flex items-center justify-center shadow-md hover:bg-[#1C293B] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
              <span className="font-semibold text-[#10B981]">{guide.categoryLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{guide.readTime}</span>
              <span aria-hidden="true">·</span>
              <span>{guide.updatedLabel}</span>
            </div>
            <h2
              id="guide-modal-title"
              className="font-display text-2xl font-bold text-white text-balance"
            >
              {guide.title}
            </h2>
            <p className="text-sm sm:text-base text-[#94A3B8] leading-relaxed">{guide.summary}</p>
          </div>

          <div className="space-y-5 pt-2 border-t border-[#263449]">
            {guide.sections.map((section) => (
              <div key={section.heading} className="space-y-1.5">
                <h3 className="font-display text-base font-bold text-white">
                  {section.heading}
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">{section.body}</p>
              </div>
            ))}
          </div>

          <div className="bg-[#1C293B] border border-[#263449] rounded-xl p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-white">
              Quick Comparison Checklist
            </h3>
            <ul className="space-y-2">
              {guide.keyChecklist.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm text-slate-200">
                  <Check className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-[#263449]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-[#263449] text-sm font-medium text-slate-300 hover:bg-[#1C293B] cursor-pointer"
            >
              Close Guide
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigateCategory(guide.categorySlug);
              }}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold transition-colors cursor-pointer shadow-xs"
            >
              <span>Explore {guide.categoryLabel}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
