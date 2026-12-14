import { ArrowRight, BookOpen, ShieldCheck } from 'lucide-react';
import { PageSlug } from '../types';
import { getPathForPage } from '../utils/router';

interface NewsletterSectionProps {
  onNavigate?: (page: PageSlug) => void;
}

export function NewsletterSection({ onNavigate }: NewsletterSectionProps) {
  return (
    <section
      aria-labelledby="education-hub-heading"
      className="bg-[#0A101C] text-white py-16 sm:py-20 border-t border-b border-[#263449]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
        <div className="bg-[#151F30] border border-[#263449] rounded-2xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-3">
            <p className="text-xs font-semibold text-[#10B981]">
              Independent U.S. Financial Education
            </p>
            <h2
              id="education-hub-heading"
              className="font-display text-2xl sm:text-3xl font-bold text-white text-balance"
            >
              Research rates, disclosures, and consumer checklists before you apply.
            </h2>
            <p className="text-sm sm:text-base text-[#94A3B8] leading-relaxed max-w-2xl">
              Browse our published personal finance articles and category evaluation checklists to compare APRs, fees, and coverage rules clearly.
            </p>
          </div>

          <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-3">
            {onNavigate ? (
              <>
                <a
                  href={getPathForPage('blog')}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('blog');
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold transition-colors whitespace-nowrap shadow-xs"
                >
                  <BookOpen className="w-4 h-4" aria-hidden="true" />
                  <span>Read Financial Articles</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
                <a
                  href={getPathForPage('editorial-policy')}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('editorial-policy');
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl border border-[#263449] hover:border-[#10B981] bg-[#1C293B] text-white text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <ShieldCheck className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                  <span>Editorial Policy</span>
                </a>
              </>
            ) : (
              <a
                href={getPathForPage('blog')}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold transition-colors whitespace-nowrap shadow-xs"
              >
                <BookOpen className="w-4 h-4" aria-hidden="true" />
                <span>Read Financial Articles</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
