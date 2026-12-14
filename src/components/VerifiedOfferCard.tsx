import { ArrowUpRight, Globe, Info, ShieldCheck } from 'lucide-react';
import { getCategoryBySlug } from '../data/categories';
import { sanitizeExternalUrl } from '../services/storageService';
import { ManagedOffer } from '../types/dashboard';

export type OfferInspectMode = 'details';

interface VerifiedOfferCardProps {
  offer: ManagedOffer;
  onInspect: (offer: ManagedOffer, mode: OfferInspectMode) => void;
}

export function VerifiedOfferCard({ offer, onInspect }: VerifiedOfferCardProps) {
  const category = getCategoryBySlug(offer.categorySlug);
  const safeUrl = sanitizeExternalUrl(offer.affiliateUrl);

  return (
    <article className="fintech-card-interactive p-6 flex flex-col justify-between gap-5">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#94A3B8]">
          <span className="font-semibold text-[#10B981]">Verified Offer</span>
          <span aria-hidden="true">·</span>
          <span className="font-medium text-white">{offer.providerName}</span>
          <span aria-hidden="true">·</span>
          <span>{category?.shortTitle || offer.categorySlug}</span>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-2 max-w-xl">
            <h3 className="font-display text-lg sm:text-xl font-bold text-white">
              {offer.productName}
            </h3>
            <p className="text-sm text-[#94A3B8] leading-relaxed">
              {offer.notes
                ? offer.notes
                : `Active verified listing from ${offer.providerName}. Review full product terms, rates, and eligibility directly on the provider's official website.`}
            </p>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onInspect(offer, 'details')}
              className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl border border-[#263449] hover:border-[#10B981] bg-[#1C293B] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981]"
            >
              Offer Details
            </button>
            {safeUrl && (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer nofollow sponsored"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <span>Visit Official Website</span>
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-[#263449]">
          <div>
            <p className="text-xs text-[#94A3B8]">Provider</p>
            <p className="mt-1 text-sm font-semibold text-white">{offer.providerName}</p>
          </div>
          <div>
            <p className="text-xs text-[#94A3B8]">Availability</p>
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

        <div className="pt-3 border-t border-[#263449] flex items-start gap-2.5 text-xs text-[#94A3B8]">
          <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            Rates, fees, and eligibility depend on applicant profile and provider terms. Verify official disclosures directly on {offer.providerName}&apos;s website before applying.
          </p>
        </div>
      </div>

      <p className="text-xs text-[#94A3B8] pt-3 border-t border-[#263449] flex items-center gap-2">
        <Info className="w-3.5 h-3.5 text-[#10B981] shrink-0" aria-hidden="true" />
        <span>FinovaX may earn referral compensation if you apply through an active partner link.</span>
      </p>
    </article>
  );
}
