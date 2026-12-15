import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, Info } from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { CategoryIcon } from '../components/CategoryIcon';
import { NewsletterSection } from '../components/NewsletterSection';
import { OfferInspectMode, VerifiedOfferCard } from '../components/VerifiedOfferCard';
import { getCategoryBySlug, PRODUCT_CATEGORIES } from '../data/categories';
import { FEATURED_GUIDES } from '../data/guides';
import { BlogArticle, FinancialGuide, PageSlug, ProductCategorySlug } from '../types';
import { ManagedOffer } from '../types/dashboard';
import { isArticleFreshForPublicDisplay } from '../utils/articleFreshness';
import { getPathForPage } from '../utils/router';

interface CategoryPageProps {
  slug: ProductCategorySlug;
  verifiedOffers: ManagedOffer[];
  extraArticles?: BlogArticle[];
  isLoadingOffers?: boolean;
  onNavigate: (page: PageSlug) => void;
  onInspectOffer: (offer: ManagedOffer, mode: OfferInspectMode) => void;
  onSelectGuide: (guide: FinancialGuide) => void;
}

export function CategoryPage({
  slug,
  verifiedOffers,
  extraArticles = [],
  isLoadingOffers = false,
  onNavigate,
  onInspectOffer,
  onSelectGuide,
}: CategoryPageProps) {
  const category = getCategoryBySlug(slug);
  const offers = verifiedOffers.filter((offer) => offer.categorySlug === slug);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  useEffect(() => {
    setOpenFaqIndex(0);
  }, [slug]);

  if (!category) {
    return null;
  }

  const relatedGuide =
    FEATURED_GUIDES.find((g) => g.categorySlug === slug) || FEATURED_GUIDES[0];

  const nowMs = Date.now();
  const categoryArticles = extraArticles
    .filter(
      (a) =>
        isArticleFreshForPublicDisplay(a.publishedAt, nowMs) &&
        (a.categorySlug === slug ||
          (a.relatedCategorySlugs && a.relatedCategorySlugs.includes(slug)))
    )
    .slice(0, 3);

  return (
    <div className="bg-[#0B1220] text-[#F8FAFC]">
      {/* Top Category Hero Banner */}
      <section className="bg-[#0A101C] text-white border-b border-[#263449]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 sm:py-14 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Breadcrumbs
              items={[
                { label: 'Home', page: 'home' },
                { label: category.title },
              ]}
              onNavigate={onNavigate}
            />

            <a
              href={getPathForPage('home')}
              onClick={(e) => {
                e.preventDefault();
                onNavigate('home');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#94A3B8] hover:text-white transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Home</span>
            </a>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-8 space-y-4">
              <div className="inline-flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-[#151F30] border border-[#263449] text-[#10B981] flex items-center justify-center shrink-0">
                  <CategoryIcon slug={category.slug} className="w-5 h-5" />
                </div>
                <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
                  {category.title}
                </h1>
              </div>

              <p className="text-base sm:text-lg text-slate-200 leading-relaxed max-w-2xl">
                {category.description}
              </p>

              <p className="text-sm text-[#94A3B8] leading-relaxed max-w-2xl">
                {category.heroSummary}
              </p>
            </div>

            <div className="lg:col-span-4 bg-[#151F30] border border-[#263449] rounded-2xl p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#10B981]">
                <Info className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Affiliate &amp; Verification Disclosure</span>
              </div>
              <p className="text-xs sm:text-sm text-[#94A3B8] leading-relaxed">
                {category.comparisonDisclosureNote}
              </p>
              <a
                href={getPathForPage('affiliate-disclosure')}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('affiliate-disclosure');
                }}
                className="inline-block text-xs font-semibold text-[#10B981] hover:underline"
              >
                Read Full Affiliate Disclosure
              </a>
            </div>
          </div>

          {/* Quick Category Switcher */}
          <div className="pt-4 border-t border-[#263449]">
            <nav aria-label="All Financial Categories" className="flex items-center gap-2 overflow-x-auto pb-1">
              {PRODUCT_CATEGORIES.map((cat) => {
                const active = cat.slug === slug;
                return (
                  <a
                    key={cat.slug}
                    href={getPathForPage(cat.slug)}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(cat.slug);
                    }}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[#10B981] text-white shadow-xs'
                        : 'bg-[#151F30] border border-[#263449] text-[#94A3B8] hover:border-[#10B981] hover:text-white'
                    }`}
                  >
                    {cat.shortTitle}
                  </a>
                );
              })}
            </nav>
          </div>
        </div>
      </section>

      {/* Main Verified Offers, Educational Overview & Criteria Content */}
      <section className="py-12 sm:py-16 bg-[#0B1220]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: Verified Offer List + Educational Deep Dive */}
            <div className="lg:col-span-8 space-y-8">
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                    Verified {category.title} Offers
                  </h2>
                  <p className="text-sm text-[#94A3B8]">
                    {isLoadingOffers
                      ? 'Checking verified listings...'
                      : offers.length > 0
                      ? `Showing ${offers.length} verified active ${
                          offers.length === 1 ? 'offer' : 'offers'
                        }`
                      : 'Only verified, active offers are published here.'}
                  </p>
                </div>

                {isLoadingOffers ? (
                  <div className="fintech-card p-8 text-center text-sm text-[#94A3B8]">
                    Loading verified offers...
                  </div>
                ) : offers.length > 0 ? (
                  offers.map((offer) => (
                    <VerifiedOfferCard
                      key={offer.id}
                      offer={offer}
                      onInspect={onInspectOffer}
                    />
                  ))
                ) : (
                  <div className="fintech-card p-8 sm:p-10 text-center space-y-4">
                    <div className="w-12 h-12 rounded-xl bg-[#1C293B] border border-[#263449] text-[#10B981] flex items-center justify-center mx-auto">
                      <CategoryIcon slug={category.slug} className="w-5 h-5" />
                    </div>
                    <div className="space-y-2 max-w-lg mx-auto">
                      <h3 className="font-display text-lg font-bold text-white">
                        {category.title}
                      </h3>
                      <p className="text-sm sm:text-base text-[#94A3B8] leading-relaxed">
                        No verified offers are currently available in this category. Please check back soon.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => onSelectGuide(relatedGuide)}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold transition-colors cursor-pointer"
                      >
                        <BookOpen className="w-4 h-4" aria-hidden="true" />
                        <span>Read Related Guide</span>
                      </button>
                      <a
                        href={getPathForPage('blog')}
                        onClick={(e) => {
                          e.preventDefault();
                          onNavigate('blog');
                        }}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#263449] hover:border-[#10B981] bg-[#1C293B] text-white text-sm font-semibold transition-colors"
                      >
                        <span>Browse All Articles</span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                )}
              </div>

              {/* Educational Category Overview */}
              {category.educationalOverview && category.educationalOverview.length > 0 && (
                <article className="fintech-card p-6 sm:p-8 space-y-4">
                  <h2 className="font-display text-xl font-bold text-white">
                    Understanding {category.title} in the United States
                  </h2>
                  {category.educationalOverview.map((paragraph, pIdx) => (
                    <p
                      key={pIdx}
                      className="text-sm sm:text-base text-[#94A3B8] leading-relaxed"
                    >
                      {paragraph}
                    </p>
                  ))}
                </article>
              )}

              {/* Related Educational Articles in this Category */}
              {categoryArticles.length > 0 && (
                <div className="fintech-card p-6 sm:p-8 space-y-4">
                  <h2 className="font-display text-xl font-bold text-white">
                    Related {category.shortTitle} Articles
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {categoryArticles.map((article) => (
                      <a
                        key={article.id}
                        href={getPathForPage(`blog/${article.slug}`)}
                        onClick={(e) => {
                          e.preventDefault();
                          onNavigate(`blog/${article.slug}`);
                        }}
                        className="p-4 rounded-xl bg-[#1C293B] border border-[#263449] hover:border-[#10B981] space-y-2 transition-colors"
                      >
                        <p className="text-xs font-semibold text-[#10B981]">
                          {article.categoryLabel} · {article.readTime}
                        </p>
                        <h3 className="font-display text-sm font-bold text-white leading-snug">
                          {article.title}
                        </h3>
                        <p className="text-xs text-[#94A3B8] line-clamp-2">{article.excerpt}</p>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Bottom Disclosure Callout */}
              <div className="fintech-card p-5 flex items-start gap-3 text-xs sm:text-sm text-[#94A3B8]">
                <Info className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" aria-hidden="true" />
                <p className="leading-relaxed">
                  <span className="font-semibold text-white">Educational Notice:</span>{' '}
                  Information on this {category.title} page is strictly educational. Review our{' '}
                  <a
                    href={getPathForPage('disclaimer')}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('disclaimer');
                    }}
                    className="text-[#10B981] font-semibold hover:underline"
                  >
                    Disclaimer
                  </a>{' '}
                  and verify all rates, fees, state availability, and eligibility criteria directly with the financial provider before applying.
                </p>
              </div>
            </div>

            {/* Right: Criteria & Consumer Checklist */}
            <aside className="lg:col-span-4 space-y-6">
              <div className="fintech-card p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-white">
                  What We Compare in {category.shortTitle}
                </h2>
                <ul className="space-y-3">
                  {category.comparisonCriteria.map((criterion, idx) => (
                    <li key={criterion} className="flex items-start gap-3 text-sm text-[#94A3B8]">
                      <span className="font-mono text-xs font-semibold text-[#10B981] mt-0.5 tabular-nums">
                        0{idx + 1}
                      </span>
                      <span>{criterion}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="fintech-card p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-white">
                  U.S. Consumer Checklist
                </h2>
                <ul className="space-y-2.5">
                  {category.editorialChecklist.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-sm text-[#94A3B8]">
                      <Check
                        className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="bg-[#151F30] border border-[#263449] text-white rounded-2xl p-6 space-y-3 shadow-[0_12px_28px_rgba(0,0,0,0.35)]">
                <p className="text-xs font-semibold text-[#10B981]">Related Guide</p>
                <h2 className="font-display text-base font-bold leading-snug text-white">
                  {relatedGuide.title}
                </h2>
                <p className="text-xs text-[#94A3B8] leading-relaxed">
                  {relatedGuide.summary}
                </p>
                <button
                  type="button"
                  onClick={() => onSelectGuide(relatedGuide)}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#10B981] hover:text-white transition-colors pt-1 cursor-pointer"
                >
                  <span>Open Guide</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </aside>
          </div>

          {/* Category FAQs */}
          <div className="mt-14 pt-12 border-t border-[#263449] max-w-3xl space-y-6">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#10B981]">Frequently Asked Questions</p>
              <h2 className="font-display text-2xl font-bold text-white">
                {category.title} Basics
              </h2>
            </div>

            <div className="space-y-3">
              {category.faqs.map((faq, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div
                    key={faq.question}
                    className="fintech-card overflow-hidden"
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left cursor-pointer hover:bg-[#1C293B] transition-colors"
                    >
                      <span className="font-display text-sm sm:text-base font-semibold text-white">
                        {faq.question}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#94A3B8] shrink-0 transition-transform duration-150 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-4 text-sm text-[#94A3B8] leading-relaxed border-t border-[#263449] pt-3">
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <NewsletterSection onNavigate={onNavigate} />
    </div>
  );
}
