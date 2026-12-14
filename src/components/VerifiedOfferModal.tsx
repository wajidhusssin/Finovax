import { useEffect } from 'react';
import { ArrowUpRight, Globe, Info, ShieldCheck, X } from 'lucide-react';
import { getCategoryBySlug } from '../data/categories';
import { sanitizeExternalUrl } from '../services/storageService';
import { PageSlug } from '../types';
import { ManagedOffer } from '../types/dashboard';

interface VerifiedOfferModalProps {
  offer: ManagedOffer | null;
  onClose: () => void;
  onNavigate: (page: PageSlug) => void;
}

export function VerifiedOfferModal({ offer, onClose, onNavigate }: VerifiedOfferModalProps) {
  useEffect(() => {
    if (!offer) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [offer, onClose]);

  if (!offer) return null;

  const category = getCategoryBySlug(offer.categorySlug);
  const safeUrl = sanitizeExternalUrl(offer.affiliateUrl);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="offer-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1220]/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-[#151F30] rounded-2xl border border-[#263449] max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-[0_24px_60px_rgba(0,0,0,0.6)] p-6 sm:p-8 space-y-6 text-[#F8FAFC]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
              <span className="font-semibold text-[#10B981]">
                {category?.shortTitle || offer.categorySlug}
              </span>
              <span aria-hidden="true">·</span>
              <span>{offer.providerName}</span>
            </div>
            <h2
              id="offer-modal-title"
              className="font-display text-xl sm:text-2xl font-bold text-white"
            >
              {offer.productName}
            </h2>
            <p className="text-sm text-[#94A3B8] leading-relaxed">
              {offer.notes ||
                `Verified partner listing for ${offer.providerName}. Review full product disclosures and current terms on the official provider website.`}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close offer details"
            className="w-10 h-10 rounded-xl border border-[#263449] text-slate-300 hover:bg-[#1C293B] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-[#1C293B] border border-[#263449]">
          <div>
            <p className="text-xs text-[#94A3B8]">Provider</p>
            <p className="mt-1 text-sm font-semibold text-white">{offer.providerName}</p>
          </div>
          <div>
            <p className="text-xs text-[#94A3B8]">Market</p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-white">
              <Globe className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
              <span>{offer.country || 'United States'}</span>
            </p>
          </div>
          <div>
            <p className="text-xs text-[#94A3B8]">Last Updated</p>
            <p className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
              {offer.updatedAt}
            </p>
          </div>
        </div>

        <div className="space-y-2 text-sm">
          <h3 className="font-display text-sm font-bold text-white flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
            <span>Direct Provider Verification</span>
          </h3>
          <p className="text-[#94A3B8] leading-relaxed">
            Interest rates, fees, state availability, and eligibility terms are set solely by {offer.providerName}. Always inspect the official disclosures on the provider&apos;s website before submitting an application.
          </p>
        </div>

        <div className="rounded-xl border border-[#263449] bg-[#1C293B] p-4 flex items-start gap-3">
          <Info className="w-5 h-5 text-[#10B981] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1 text-xs text-[#94A3B8] leading-relaxed">
            <p className="font-semibold text-white">FTC Affiliate Disclosure</p>
            <p>
              FinovaX may earn referral compensation when visitors click verified partner links and complete eligible actions on a provider&apos;s official site.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-[#263449]">
          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigate('affiliate-disclosure');
            }}
            className="text-xs font-semibold text-[#10B981] hover:underline text-left cursor-pointer"
          >
            Read Full Affiliate Disclosure
          </button>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-[#263449] hover:border-[#10B981] bg-[#1C293B] text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Close
            </button>
            {safeUrl && (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer nofollow sponsored"
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold transition-colors"
              >
                <span>Visit Official Website</span>
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
