import { useState, useMemo } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileCheck2,
  Info,
  Scale,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { motion } from 'motion/react';
import { CategoryIcon } from '../components/CategoryIcon';
import { NewsletterSection } from '../components/NewsletterSection';
import { OfferInspectMode, VerifiedOfferCard } from '../components/VerifiedOfferCard';
import { getCategoryBySlug, PRODUCT_CATEGORIES } from '../data/categories';
import { FEATURED_GUIDES } from '../data/guides';
import { BlogArticle, FinancialGuide, PageSlug, ProductCategorySlug } from '../types';
import { ManagedOffer } from '../types/dashboard';
import { isArticleFreshForPublicDisplay } from '../utils/articleFreshness';
import { getPathForPage } from '../utils/router';

interface HomePageProps {
  verifiedOffers: ManagedOffer[];
  extraArticles?: BlogArticle[];
  isLoadingOffers?: boolean;
  onNavigate: (page: PageSlug) => void;
  onSelectGuide: (guide: FinancialGuide) => void;
  onInspectOffer: (offer: ManagedOffer, mode: OfferInspectMode) => void;
}

export function HomePage({
  verifiedOffers,
  extraArticles = [],
  isLoadingOffers = false,
  onNavigate,
  onSelectGuide,
  onInspectOffer,
}: HomePageProps) {
  const [activeCompareSlug, setActiveCompareSlug] =
    useState<ProductCategorySlug>('credit-cards');

  const activeCategory = useMemo(
    () => getCategoryBySlug(activeCompareSlug) || PRODUCT_CATEGORIES[0],
    [activeCompareSlug]
  );
  const activeOffers = useMemo(
    () => verifiedOffers.filter((offer) => offer.categorySlug === activeCompareSlug),
    [verifiedOffers, activeCompareSlug]
  );
  const freshLatestArticles = useMemo(
    () =>
      extraArticles
        .filter((article) => isArticleFreshForPublicDisplay(article.publishedAt))
        .slice(0, 3),
    [extraArticles]
  );

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="bg-[#0B1220] text-[#F8FAFC] min-h-screen">
      {/* 1. Hero Section */}
      <section className="relative overflow-hidden border-b border-[#263449] bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.12),_transparent_60%)]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-16 sm:py-20 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-7 flex flex-col justify-center space-y-6"
            >
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#151F30] border border-[#263449] text-xs font-semibold text-[#10B981] w-fit">
                <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span>U.S. Financial Education &amp; Transparent Comparisons</span>
              </div>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold text-white tracking-tight leading-[1.08] text-balance">
                Make Smarter Financial Decisions with FinovaX
              </h1>

              <p className="text-base sm:text-lg text-[#94A3B8] leading-relaxed max-w-2xl">
                Explore financial guides, compare available financial products, and learn how to make informed money decisions. Independent U.S. consumer education for credit cards, loans, mortgages, banking, and insurance.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => scrollToSection('featured-guides')}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm sm:text-base font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <span>Explore Financial Guides</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => scrollToSection('categories-section')}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl border border-[#263449] hover:border-[#10B981] bg-[#151F30] text-white text-sm sm:text-base font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981]"
                >
                  <BookOpen className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                  <span>Explore Financial Categories</span>
                </button>
              </div>

              <div className="pt-4 border-t border-[#263449] flex flex-wrap items-center gap-6 text-xs text-[#94A3B8]">
                <span>Developed by Wajid Hussain</span>
                <span aria-hidden="true">·</span>
                <span>U.S. Consumer Financial Resource</span>
                <span aria-hidden="true">·</span>
                <span>FTC-Aligned Disclosures</span>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-5"
            >
              <div className="relative h-72 sm:h-96 lg:h-[420px] rounded-2xl overflow-hidden bg-[#151F30] border border-[#263449] shadow-[0_24px_60px_rgba(0,0,0,0.5)]">
                <img
                  src="/assets/images/hero_us_fintech_1797005942471.jpg"
                  alt="Modern U.S. financial planning workspace overlooking a skyline"
                  width={1200}
                  height={900}
                  loading="eager"
                  fetchPriority="high"
                  referrerPolicy="no-referrer"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#0B1220]/80 via-[#0B1220]/20 to-transparent"
                />
                <div className="absolute bottom-4 left-4 right-4 bg-[#151F30]/90 backdrop-blur-md border border-[#263449] p-4 rounded-xl space-y-1">
                  <p className="text-xs font-semibold text-[#10B981]">Independent Financial Research</p>
                  <p className="text-sm font-bold text-white">Compare APRs, Terms &amp; Options Transparently</p>
                </div>
              </div>
            </motion.div>
          </div>

          {/* 4-column structured platform trust strip */}
          <div className="mt-16 pt-8 border-t border-[#263449] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-[#151F30] border border-[#263449] rounded-2xl p-5 space-y-2">
              <p className="text-xs font-semibold text-[#10B981]">08 Core Verticals</p>
              <p className="text-sm text-[#94A3B8]">
                Personal loans, credit cards, mortgages, auto loans, insurance, banking, business financing, and credit building.
              </p>
            </div>
            <div className="bg-[#151F30] border border-[#263449] rounded-2xl p-5 space-y-2">
              <p className="text-xs font-semibold text-[#10B981]">Transparent Disclosures</p>
              <p className="text-sm text-[#94A3B8]">
                Clear educational methodology and FTC-compliant affiliate disclosures designed to protect consumers.
              </p>
            </div>
            <div className="bg-[#151F30] border border-[#263449] rounded-2xl p-5 space-y-2">
              <p className="text-xs font-semibold text-[#10B981]">U.S. Consumer Focus</p>
              <p className="text-sm text-[#94A3B8]">
                Rooted in Truth in Lending Act standards, credit scoring fundamentals, and budgeting strategies.
              </p>
            </div>
            <div className="bg-[#151F30] border border-[#263449] rounded-2xl p-5 space-y-2">
              <p className="text-xs font-semibold text-[#10B981]">Independent Guidance</p>
              <p className="text-sm text-[#94A3B8]">
                Unbiased educational articles designed to help you research and compare before applying.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Interactive Financial Product Comparison Section */}
      <section id="comparison-explorer" className="py-16 sm:py-20 bg-[#0A101C] border-b border-[#263449]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-semibold text-[#10B981]">Financial Product Comparison</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white text-balance">
                Compare product structures side by side
              </h2>
              <p className="text-sm sm:text-base text-[#94A3B8]">
                Select a U.S. financial category below to inspect verified active offers or explore our evaluation checklists.
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigate(activeCategory.slug)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold transition-colors whitespace-nowrap self-start lg:self-auto cursor-pointer shadow-xs"
            >
              <span>Full {activeCategory.shortTitle} Page</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Interactive Category Tabs */}
          <div
            role="tablist"
            aria-label="Select financial product category to compare"
            className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none"
          >
            {PRODUCT_CATEGORIES.map((category) => {
              const active = category.slug === activeCompareSlug;
              return (
                <button
                  key={category.slug}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => setActiveCompareSlug(category.slug)}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#10B981] text-white shadow-xs'
                      : 'bg-[#151F30] border border-[#263449] text-[#94A3B8] hover:border-[#10B981] hover:text-white'
                  }`}
                >
                  <CategoryIcon
                    slug={category.slug}
                    className={`w-4 h-4 ${active ? 'text-white' : 'text-[#10B981]'}`}
                  />
                  <span>{category.shortTitle}</span>
                </button>
              );
            })}
          </div>

          {/* Affiliate Disclosure Strip */}
          <div className="bg-[#151F30] border border-[#263449] rounded-2xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#94A3B8]">
            <div className="flex items-start sm:items-center gap-2.5">
              <Info className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
              <p>
                <span className="font-semibold text-white">Affiliate Disclosure:</span>{' '}
                FinovaX displays only verified, active offers when available and may earn referral compensation from partner links.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('affiliate-disclosure')}
              className="font-semibold text-[#10B981] hover:underline whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
            >
              Read Disclosure
            </button>
          </div>

          {/* Verified Offer Cards or Clean Empty State */}
          <div className="space-y-4">
            {isLoadingOffers ? (
              <div className="bg-[#151F30] border border-[#263449] rounded-2xl p-8 text-center text-sm text-[#94A3B8]">
                Checking verified offers for {activeCategory.title}...
              </div>
            ) : activeOffers.length > 0 ? (
              activeOffers.map((offer) => (
                <VerifiedOfferCard
                  key={offer.id}
                  offer={offer}
                  onInspect={onInspectOffer}
                />
              ))
            ) : (
              <div className="bg-[#151F30] border border-[#263449] rounded-2xl p-8 sm:p-10 text-center space-y-4">
                <div className="w-11 h-11 rounded-xl bg-[#1C293B] border border-[#263449] text-[#10B981] flex items-center justify-center mx-auto">
                  <CategoryIcon slug={activeCategory.slug} className="w-5 h-5" />
                </div>
                <div className="space-y-2 max-w-xl mx-auto">
                  <h3 className="font-display text-lg font-bold text-white">
                    {activeCategory.title}
                  </h3>
                  <p className="text-sm sm:text-base text-[#94A3B8] leading-relaxed">
                    No verified offers are currently available in this category. Please check back soon. In the meantime, explore our financial education guides.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate(activeCategory.slug)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <span>Open {activeCategory.shortTitle} Guide</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('blog')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#263449] hover:border-[#10B981] bg-[#1C293B] text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                    <span>Explore Education Guides</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 3. Financial Categories Directory */}
      <section id="categories-section" className="py-16 sm:py-20 bg-[#0B1220]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-semibold text-[#10B981]">Financial Product Directory</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white text-balance">
                Explore dedicated guides across all 8 financial categories
              </h2>
            </div>
            <p className="text-sm text-[#94A3B8] max-w-sm">
              Open any category page for structured criteria, evaluation checklists, and consumer FAQs.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {PRODUCT_CATEGORIES.map((category) => (
              <a
                key={category.slug}
                href={getPathForPage(category.slug)}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(category.slug);
                }}
                className="group bg-[#151F30] border border-[#263449] rounded-2xl p-6 flex flex-col justify-between gap-5 transition-all duration-150 hover:border-[#10B981] hover:shadow-[0_12px_28px_rgba(0,0,0,0.4)] hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981]"
              >
                <div className="space-y-4">
                  <div className="w-11 h-11 rounded-xl bg-[#1C293B] text-[#10B981] border border-[#263449] flex items-center justify-center group-hover:bg-[#10B981] group-hover:text-white transition-colors">
                    <CategoryIcon slug={category.slug} className="w-5 h-5" />
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-display text-lg font-bold text-white group-hover:text-[#10B981] transition-colors">
                      {category.title}
                    </h3>
                    <p className="text-sm text-[#94A3B8] leading-relaxed">
                      {category.tagline}
                    </p>
                  </div>
                </div>

                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#10B981]">
                  <span>Explore {category.shortTitle}</span>
                  <ArrowRight
                    className="w-4 h-4 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Featured Financial Guides */}
      <section id="featured-guides" className="py-16 sm:py-20 bg-[#0A101C] border-t border-[#263449]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-semibold text-[#10B981]">Featured Financial Guides</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white text-balance">
                In-depth guides for U.S. borrowing, credit, and banking decisions
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('blog')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#10B981] hover:text-[#059669] cursor-pointer self-start md:self-auto"
            >
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              <span>Browse All Editorial Content</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {FEATURED_GUIDES.map((guide) => (
              <article
                key={guide.id}
                className="bg-[#151F30] border border-[#263449] rounded-2xl overflow-hidden flex flex-col justify-between transition-all hover:border-[#10B981]"
              >
                <div>
                  <div className="aspect-[4/3] bg-[#1C293B] overflow-hidden">
                    <img
                      src={guide.imagePath}
                      alt={guide.imageAlt}
                      width={800}
                      height={600}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-6 space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
                      <span className="font-semibold text-[#10B981]">{guide.categoryLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{guide.readTime}</span>
                    </div>
                    <h3 className="font-display text-lg font-bold text-white leading-snug">
                      {guide.title}
                    </h3>
                    <p className="text-sm text-[#94A3B8] leading-relaxed">{guide.summary}</p>
                  </div>
                </div>

                <div className="px-6 pb-6 pt-2">
                  <button
                    type="button"
                    onClick={() => onSelectGuide(guide)}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#10B981] hover:text-white transition-colors cursor-pointer"
                  >
                    <span>Read Full Guide</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Latest Educational Articles */}
      <section className="py-16 sm:py-20 bg-[#0B1220] border-t border-[#263449]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-semibold text-[#10B981]">Latest Educational Articles</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white text-balance">
                Practical insights across personal finance categories
              </h2>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('blog')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#263449] hover:border-[#10B981] bg-[#151F30] text-sm font-semibold text-white transition-colors cursor-pointer self-start md:self-auto"
            >
              <span>View All Articles</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {freshLatestArticles.length === 0 ? (
            <div className="border border-[#263449] rounded-2xl p-8 bg-[#151F30] text-center space-y-3">
              <p className="font-display text-lg font-bold text-white">
                Fresh Weekly Editorial Articles Coming Soon
              </p>
              <p className="text-sm text-[#94A3B8] max-w-xl mx-auto leading-relaxed">
                FinovaX features educational financial articles published within the latest 10 days. New articles publish Mondays, Wednesdays, and Fridays—meanwhile, explore our in-depth U.S. comparison guides above.
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('blog')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  <BookOpen className="w-4 h-4" aria-hidden="true" />
                  <span>Explore Guides Library</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {freshLatestArticles.map((article) => (
                <article
                  key={article.id}
                  className="border border-[#263449] rounded-2xl p-6 flex flex-col justify-between gap-5 bg-[#151F30] transition-all hover:border-[#10B981]"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
                      <span className="font-semibold text-[#10B981]">{article.categoryLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{article.readTime}</span>
                    </div>
                    <h3 className="font-display text-lg font-bold text-white leading-snug">
                      <a
                        href={getPathForPage(`blog/${article.slug}`)}
                        onClick={(e) => {
                          e.preventDefault();
                          onNavigate(`blog/${article.slug}`);
                        }}
                        className="hover:text-[#10B981] transition-colors"
                      >
                        {article.title}
                      </a>
                    </h3>
                    <p className="text-sm text-[#94A3B8] leading-relaxed">{article.excerpt}</p>
                  </div>

                  <a
                    href={getPathForPage(`blog/${article.slug}`)}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(`blog/${article.slug}`);
                    }}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#10B981] hover:text-[#059669] transition-colors self-start"
                  >
                    <span>Read Full Article</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </a>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 6. Why Choose FinovaX? (Trust & Transparency Section) */}
      <section className="py-16 sm:py-20 bg-[#0A101C] border-t border-[#263449]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-10">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold text-[#10B981]">Why Choose FinovaX?</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white text-balance">
              Educational guidance built on trust and clarity
            </h2>
            <p className="text-sm sm:text-base text-[#94A3B8] leading-relaxed">
              We separate independent consumer education from commercial partnerships and only display verified, active financial listings.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-[#151F30] border border-[#263449] rounded-2xl p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#1C293B] text-[#10B981] border border-[#263449] flex items-center justify-center">
                <BookOpen className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="font-display text-base font-bold text-white">
                Educational Financial Resources
              </h3>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                Comprehensive guides covering U.S. credit building, budgeting, loan comparisons, and savings strategies.
              </p>
            </div>

            <div className="bg-[#151F30] border border-[#263449] rounded-2xl p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#1C293B] text-[#10B981] border border-[#263449] flex items-center justify-center">
                <Scale className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="font-display text-base font-bold text-white">
                Easy-to-Understand Comparisons
              </h3>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                Structured side-by-side product metrics and terms designed to make evaluating financial options straightforward.
              </p>
            </div>

            <div className="bg-[#151F30] border border-[#263449] rounded-2xl p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#1C293B] text-[#10B981] border border-[#263449] flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="font-display text-base font-bold text-white">
                Transparent Affiliate Disclosures
              </h3>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                Full FTC-aligned disclosure policies ensuring you always know how we operate and how partner links work.
              </p>
            </div>

            <div className="bg-[#151F30] border border-[#263449] rounded-2xl p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#1C293B] text-[#10B981] border border-[#263449] flex items-center justify-center">
                <FileCheck2 className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="font-display text-base font-bold text-white">
                Independent Financial Research
              </h3>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                Unbiased editorial research focused entirely on helping consumers make informed decisions before applying.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 7. How It Works Section */}
      <section className="py-16 sm:py-20 bg-[#0B1220] border-t border-[#263449]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-12">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold text-[#10B981]">How It Works</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white text-balance">
              Simple 3-step financial research process
            </h2>
            <p className="text-sm sm:text-base text-[#94A3B8] leading-relaxed">
              Our platform is designed to make comparing financial products transparent and educational.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="bg-[#151F30] border border-[#263449] rounded-2xl p-8 space-y-4 relative">
              <span className="absolute top-6 right-6 font-display font-black text-3xl text-[#263449]">
                01
              </span>
              <div className="w-12 h-12 rounded-xl bg-[#10B981]/15 text-[#10B981] flex items-center justify-center font-bold text-lg">
                1
              </div>
              <h3 className="font-display text-xl font-bold text-white">
                Explore financial information
              </h3>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                Browse our comprehensive guides and articles across credit cards, loans, mortgages, banking, and insurance.
              </p>
            </div>

            <div className="bg-[#151F30] border border-[#263449] rounded-2xl p-8 space-y-4 relative">
              <span className="absolute top-6 right-6 font-display font-black text-3xl text-[#263449]">
                02
              </span>
              <div className="w-12 h-12 rounded-xl bg-[#10B981]/15 text-[#10B981] flex items-center justify-center font-bold text-lg">
                2
              </div>
              <h3 className="font-display text-xl font-bold text-white">
                Compare available options
              </h3>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                Review structured product criteria, transparent disclosures, and evaluation checklists to understand what fits your goals.
              </p>
            </div>

            <div className="bg-[#151F30] border border-[#263449] rounded-2xl p-8 space-y-4 relative">
              <span className="absolute top-6 right-6 font-display font-black text-3xl text-[#263449]">
                03
              </span>
              <div className="w-12 h-12 rounded-xl bg-[#10B981]/15 text-[#10B981] flex items-center justify-center font-bold text-lg">
                3
              </div>
              <h3 className="font-display text-xl font-bold text-white">
                Visit official provider website
              </h3>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                Click through to the provider&apos;s official website to verify current rates, fees, terms, and submit an application.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 8. Financial Education Section */}
      <section className="py-16 sm:py-20 bg-[#0A101C] border-t border-[#263449]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-8">
          <div className="max-w-3xl space-y-4">
            <p className="text-xs font-semibold text-[#10B981]">Consumer Empowerment</p>
            <h2 className="font-display text-2xl sm:text-4xl font-bold text-white tracking-tight text-balance">
              Mastering Personal Finance &amp; Borrowing Costs
            </h2>
            <p className="text-base text-[#94A3B8] leading-relaxed">
              Personal finance education is the cornerstone of long-term financial health. Understanding credit scores, Annual Percentage Rates (APRs), loan amortization schedules, and high-yield savings mechanisms empowers you to keep more of your hard-earned money.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4">
            <div className="bg-[#151F30] border border-[#263449] rounded-2xl p-6 space-y-3">
              <h3 className="font-display text-lg font-bold text-white">Understanding Credit Scores</h3>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                Your FICO and VantageScore ratings dictate loan approval odds and interest rates. Timely payments, low credit utilization ratios, and a stable credit history are vital for unlocking prime financing terms.
              </p>
            </div>
            <div className="bg-[#151F30] border border-[#263449] rounded-2xl p-6 space-y-3">
              <h3 className="font-display text-lg font-bold text-white">Evaluating Borrowing Costs</h3>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                Always review the Truth in Lending disclosures. APR reflects the true annual cost of borrowing including fees, whereas nominal interest rate alone can understate total expenses over the life of a loan.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 9. Affiliate Disclosure Box */}
      <section className="py-12 bg-[#0B1220] border-t border-[#263449]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <div className="bg-[#151F30] border border-[#263449] rounded-2xl p-6 sm:p-8 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#1C293B] text-[#10B981] border border-[#263449] flex items-center justify-center shrink-0">
                  <Info className="w-5 h-5" aria-hidden="true" />
                </div>
                <h2 className="font-display text-lg font-bold text-white">
                  FTC Affiliate Disclosure &amp; Legal Notice
                </h2>
              </div>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                FinovaX may earn compensation when visitors click certain links or apply for products through our partner websites. This compensation may influence which products are displayed and where they appear. Our content is intended for educational and informational purposes and is not financial, legal or tax advice. FinovaX is an independent educational comparison resource and is not a bank, lender, broker, or financial advisor. Read our{' '}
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
                and{' '}
                <a
                  href={getPathForPage('editorial-policy')}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('editorial-policy');
                  }}
                  className="text-[#10B981] font-semibold hover:underline"
                >
                  Editorial Policy
                </a>
                .
              </p>
          </div>
        </div>
      </section>

      {/* 10. Educational Resources Section */}
      <NewsletterSection onNavigate={onNavigate} />
    </div>
  );
}
