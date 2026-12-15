import { useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, Search } from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { NewsletterSection } from '../components/NewsletterSection';
import { FEATURED_GUIDES } from '../data/guides';
import { BlogArticle, FinancialGuide, PageSlug } from '../types';
import { isArticleFreshForPublicDisplay } from '../utils/articleFreshness';
import { getPathForPage } from '../utils/router';

interface BlogPageProps {
  extraArticles?: BlogArticle[];
  onNavigate: (page: PageSlug) => void;
  onSelectGuide: (guide: FinancialGuide) => void;
}

const BLOG_FAQS = [
  {
    question: 'Are the rates or examples discussed in blog articles personalized quotes?',
    answer:
      'No. All articles provide general U.S. financial education using illustrative scenarios. Always confirm current APRs, fees, and eligibility directly with licensed financial institutions.',
  },
  {
    question: 'How often should U.S. consumers compare credit, loan, and deposit terms?',
    answer:
      'Many households review insurance, high-yield savings, and credit card structures annually, and compare at least 3 lender disclosures before signing any personal, auto, or mortgage loan.',
  },
  {
    question: 'Does FinovaX provide personalized financial advice?',
    answer:
      'No. Our guides and articles are strictly educational resources designed to explain common terms, disclosures, and comparison steps.',
  },
];

export function BlogPage({
  extraArticles = [],
  onNavigate,
  onSelectGuide,
}: BlogPageProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [query, setQuery] = useState<string>('');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const allArticles = useMemo(() => {
    const nowMs = Date.now();
    const seenSlugs = new Set<string>();
    const fresh: BlogArticle[] = [];
    for (const article of extraArticles) {
      if (!isArticleFreshForPublicDisplay(article.publishedAt, nowMs)) {
        continue;
      }
      if (!seenSlugs.has(article.slug)) {
        seenSlugs.add(article.slug);
        fresh.push(article);
      }
    }
    return fresh;
  }, [extraArticles]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(allArticles.map((a) => a.categoryLabel)));
    return ['All', ...unique];
  }, [allArticles]);

  const filteredArticles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allArticles.filter((article) => {
      const matchesCat =
        selectedCategory === 'All' || article.categoryLabel === selectedCategory;
      const matchesQuery =
        !q ||
        article.title.toLowerCase().includes(q) ||
        article.excerpt.toLowerCase().includes(q) ||
        article.categoryLabel.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [allArticles, selectedCategory, query]);

  return (
    <div className="bg-[#0B1220] text-[#F8FAFC]">
      {/* Header Banner */}
      <section className="bg-[#0A101C] text-white border-b border-[#263449]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-4">
          <Breadcrumbs
            items={[
              { label: 'Home', page: 'home' },
              { label: 'Financial Guides' },
            ]}
            onNavigate={onNavigate}
          />
          <p className="text-xs font-semibold text-[#10B981]">
            Financial Education Library · U.S. Consumer Guides
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white tracking-tight max-w-2xl text-balance">
            Financial Guides &amp; Consumer Finance Articles
          </h1>
          <p className="text-base text-[#94A3B8] leading-relaxed max-w-2xl">
            Plain-English explainers covering U.S. credit scoring, Truth in Lending disclosures, mortgage estimates, small business accounts, and deposit insurance.
          </p>
        </div>
      </section>

      {/* Filters & Article Grid */}
      <section className="py-12 sm:py-16 bg-[#0B1220]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-10">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div
              role="group"
              aria-label="Filter articles by category"
              className="flex flex-wrap items-center gap-1.5"
            >
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    selectedCategory === cat
                      ? 'bg-[#10B981] text-white shadow-xs'
                      : 'bg-[#151F30] border border-[#263449] text-[#94A3B8] hover:border-[#10B981] hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="relative w-full lg:w-72">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search articles..."
                aria-label="Search blog articles"
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#1C293B] border border-[#263449] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#10B981]/40 focus:border-[#10B981]"
              />
            </div>
          </div>

          {allArticles.length === 0 ? (
            <div className="fintech-card p-10 text-center space-y-3">
              <p className="font-display text-lg font-bold text-white">
                New Weekly Articles Publishing Soon
              </p>
              <p className="text-sm text-[#94A3B8] max-w-xl mx-auto leading-relaxed">
                FinovaX displays educational articles published within the latest 10 days. New financial articles publish Mondays, Wednesdays, and Fridays—explore our Core Comparison Guides below in the meantime.
              </p>
            </div>
          ) : filteredArticles.length === 0 ? (
            <div className="fintech-card p-10 text-center space-y-3">
              <p className="font-display text-lg font-bold text-white">
                No matching educational articles found
              </p>
              <p className="text-sm text-[#94A3B8]">
                Try clearing your search term or switching back to All categories.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('All');
                  setQuery('');
                }}
                className="px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold cursor-pointer shadow-xs"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredArticles.map((article) => (
                <article
                  key={article.id}
                  className="fintech-card-interactive overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    {article.imagePath && (
                      <div className="aspect-[4/3] bg-[#1C293B] overflow-hidden">
                        <img
                          src={article.imagePath}
                          alt={article.imageAlt || article.title}
                          width={800}
                          height={600}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <div className="p-6 space-y-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
                        <span className="font-semibold text-[#10B981]">{article.categoryLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{article.readTime}</span>
                      </div>
                      <h2 className="font-display text-lg font-bold text-white leading-snug">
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
                      </h2>
                      <p className="text-sm text-[#94A3B8] leading-relaxed">{article.excerpt}</p>
                    </div>
                  </div>

                  <div className="px-6 pb-6 pt-2">
                    <a
                      href={getPathForPage(`blog/${article.slug}`)}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(`blog/${article.slug}`);
                      }}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#10B981] hover:text-[#059669]"
                    >
                      <span>Read Full Article</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Featured Guides Strip */}
          <div className="pt-8 border-t border-[#263449] space-y-6">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[#10B981]">Core Comparison Guides</p>
              <h2 className="font-display text-2xl font-bold text-white">
                Step-by-Step Buyer Frameworks
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {FEATURED_GUIDES.map((guide) => (
                <article
                  key={guide.id}
                  className="fintech-card-interactive p-6 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
                      <span className="font-semibold text-[#10B981]">{guide.categoryLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{guide.readTime}</span>
                    </div>
                    <h3 className="font-display text-base font-bold text-white">
                      {guide.title}
                    </h3>
                    <p className="text-sm text-[#94A3B8] leading-relaxed">{guide.summary}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectGuide(guide)}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#10B981] hover:text-white cursor-pointer self-start"
                  >
                    <span>Open Guide</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </article>
              ))}
            </div>
          </div>

          {/* Blog FAQ Section */}
          <div className="pt-8 border-t border-[#263449] max-w-3xl space-y-6">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[#10B981]">Editorial FAQ</p>
              <h2 className="font-display text-2xl font-bold text-white">
                Common Questions About Our Financial Guides
              </h2>
            </div>
            <div className="space-y-3">
              {BLOG_FAQS.map((faq, idx) => {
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
                      className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#1C293B] transition-colors cursor-pointer"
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
