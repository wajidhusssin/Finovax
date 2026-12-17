import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, Info } from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { NewsletterSection } from '../components/NewsletterSection';
import { getCategoryBySlug } from '../data/categories';
import { BlogArticle, PageSlug } from '../types';
import { isArticleFreshForPublicDisplay } from '../utils/articleFreshness';
import { getPathForPage, parseLocationToPage } from '../utils/router';

function formatDisplayDate(isoValue?: string | null): string | null {
  if (!isoValue) return null;
  const parsed = Date.parse(isoValue);
  if (!Number.isFinite(parsed)) return null;
  return new Date(parsed).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function stripInlineMarkdown(text: string): string {
  return text.replace(/\*\*(.*?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');
}

function isMarkdownTableBlock(lines: string[]): boolean {
  if (lines.length < 3) return false;
  const headerLine = lines[0];
  const separatorLine = lines[1];
  return (
    headerLine.includes('|') &&
    /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(separatorLine)
  );
}

function parseMarkdownTableCells(rowLine: string): string[] {
  const trimmed = rowLine.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => stripInlineMarkdown(cell.trim()));
}

interface ArticleDetailPageProps {
  slug: string;
  extraArticles?: BlogArticle[];
  isLoadingExtra?: boolean;
  onNavigate: (page: PageSlug) => void;
}

export function ArticleDetailPage({
  slug,
  extraArticles = [],
  isLoadingExtra = false,
  onNavigate,
}: ArticleDetailPageProps) {
  const nowMs = Date.now();
  const freshArticles = extraArticles.filter((item) =>
    isArticleFreshForPublicDisplay(item.publishedAt, nowMs)
  );
  const article = freshArticles.find((item) => item.slug === slug);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  useEffect(() => {
    setOpenFaqIndex(0);
  }, [slug]);

  if (!article && isLoadingExtra) {
    return (
      <section className="py-20 bg-[#0B1220]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 text-center text-sm text-[#94A3B8]">
          Loading article...
        </div>
      </section>
    );
  }

  if (!article) {
    return (
      <section className="py-20 bg-[#0B1220]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 text-center space-y-4">
          <h1 className="font-display text-2xl font-bold text-white">Article Not Found</h1>
          <p className="text-sm text-[#94A3B8]">
            The requested article could not be found. Browse all educational articles below.
          </p>
          <a
            href={getPathForPage('blog')}
            onClick={(e) => {
              e.preventDefault();
              onNavigate('blog');
            }}
            className="inline-block px-5 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold shadow-xs"
          >
            Back to Financial Guides
          </a>
        </div>
      </section>
    );
  }

  const otherFresh = freshArticles.filter((candidate) => candidate.slug !== article.slug);
  const sameCategory = otherFresh.filter(
    (candidate) => candidate.categorySlug === article.categorySlug
  );
  const fallbackFresh = otherFresh.filter(
    (candidate) => candidate.categorySlug !== article.categorySlug
  );
  const relatedArticles = [...sameCategory, ...fallbackFresh].slice(0, 2);
  const targetCategorySlug =
    article.categorySlug !== 'general' ? article.categorySlug : null;
  const relatedCategorySlugs =
    article.relatedCategorySlugs && article.relatedCategorySlugs.length > 0
      ? article.relatedCategorySlugs
      : targetCategorySlug
      ? [targetCategorySlug]
      : [];

  return (
    <div className="bg-[#0B1220] text-[#F8FAFC]">
      {/* Article Header */}
      <section className="bg-[#0A101C] text-white border-b border-[#263449]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 sm:py-14 space-y-5">
          <Breadcrumbs
            items={[
              { label: 'Home', page: 'home' },
              { label: 'Financial Guides', page: 'blog' },
              ...(targetCategorySlug
                ? [{ label: article.categoryLabel, page: targetCategorySlug as PageSlug }]
                : []),
              { label: article.title },
            ]}
            onNavigate={onNavigate}
          />

          <div className="max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
              <span className="font-semibold text-[#10B981]">{article.categoryLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{article.readTime}</span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white tracking-tight leading-[1.15] text-balance">
              {article.title}
            </h1>

            <div className="space-y-1 text-sm text-[#94A3B8]">
              <p>
                By <span className="text-slate-200 font-medium">{article.authorName}</span> · {article.authorRole} ·{' '}
                <a
                  href={getPathForPage('editorial-policy')}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('editorial-policy');
                  }}
                  className="text-[#10B981] hover:underline"
                >
                  Editorial Standards
                </a>
              </p>
              <p className="text-xs text-[#94A3B8]">
                Reviewed by{' '}
                <span className="text-slate-200 font-medium">
                  {article.reviewerName || 'Wajid Hussain (FinovaX Editorial Compliance Review)'}
                </span>
                {formatDisplayDate(article.publishedAt) && (
                  <> · Published {formatDisplayDate(article.publishedAt)}</>
                )}
                {formatDisplayDate(
                  article.lastReviewedAt || article.updatedAt || article.publishedAt
                ) && (
                  <>
                    {' '}
                    · Last Reviewed{' '}
                    {formatDisplayDate(
                      article.lastReviewedAt || article.updatedAt || article.publishedAt
                    )}
                  </>
                )}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Main Article Body + Sidebar */}
      <section className="py-12 sm:py-16 bg-[#0B1220]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <article className="lg:col-span-8 fintech-card overflow-hidden">
              {article.imagePath && (
                <div className="aspect-[16/9] bg-[#1C293B] overflow-hidden border-b border-[#263449]">
                  <img
                    src={article.imagePath}
                    alt={article.imageAlt || article.title}
                    width={1200}
                    height={675}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="p-6 sm:p-10 space-y-8">
                <p className="text-base sm:text-lg font-medium text-white leading-relaxed">
                  {article.excerpt}
                </p>

                {article.structuredSections && article.structuredSections.length > 0 ? (
                  <div className="space-y-8 border-t border-[#263449] pt-6">
                    {article.structuredSections.map((section) => (
                      <section key={section.heading} className="space-y-4">
                        <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-snug">
                          {section.heading}
                        </h2>
                        {section.subheading && (
                          <h3 className="font-display text-base sm:text-lg font-semibold text-[#10B981]">
                            {section.subheading}
                          </h3>
                        )}
                        {section.paragraphs.map((paragraph, pIdx) => (
                          <p
                            key={pIdx}
                            className="text-sm sm:text-base text-slate-200 leading-relaxed"
                          >
                            {paragraph}
                          </p>
                        ))}
                        {section.bullets && section.bullets.length > 0 && (
                          <ul className="space-y-2.5 pl-1">
                            {section.bullets.map((bullet) => (
                              <li
                                key={bullet}
                                className="flex items-start gap-2.5 text-sm sm:text-base text-slate-200 leading-relaxed"
                              >
                                <Check
                                  className="w-4 h-4 text-[#10B981] shrink-0 mt-1"
                                  aria-hidden="true"
                                />
                                <span>{bullet}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </section>
                    ))}
                  </div>
                ) : article.bodyMarkdown ? (
                  <div className="space-y-5 border-t border-[#263449] pt-6">
                    {article.bodyMarkdown
                      .split(/\n{2,}/)
                      .map((block) => block.trim())
                      .filter(Boolean)
                      .map((block, index) => {
                        if (block.startsWith('### ')) {
                          return (
                            <h3
                              key={index}
                              className="font-display text-base sm:text-lg font-semibold text-[#10B981] pt-2"
                            >
                              {block.replace(/^###\s+/, '')}
                            </h3>
                          );
                        }
                        if (block.startsWith('## ')) {
                          return (
                            <h2
                              key={index}
                              className="font-display text-xl sm:text-2xl font-bold text-white leading-snug pt-3"
                            >
                              {block.replace(/^##\s+/, '')}
                            </h2>
                          );
                        }
                        const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
                        if (isMarkdownTableBlock(lines)) {
                          const headers = parseMarkdownTableCells(lines[0]);
                          const rows = lines.slice(2).map(parseMarkdownTableCells);
                          return (
                            <div
                              key={index}
                              className="overflow-x-auto rounded-xl border border-[#263449] bg-[#1C293B]"
                            >
                              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                                <thead>
                                  <tr className="border-b border-[#263449] bg-[#151F30]">
                                    {headers.map((headerCell, hIdx) => (
                                      <th
                                        key={hIdx}
                                        className="px-4 py-3 font-display font-semibold text-white whitespace-nowrap"
                                      >
                                        {headerCell}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {rows.map((rowCells, rIdx) => (
                                    <tr
                                      key={rIdx}
                                      className="border-b last:border-b-0 border-[#263449]"
                                    >
                                      {headers.map((_, cIdx) => (
                                        <td
                                          key={cIdx}
                                          className="px-4 py-3 text-slate-200 align-top leading-relaxed"
                                        >
                                          {rowCells[cIdx] || '—'}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          );
                        }
                        if (lines.length > 0 && lines.every((l) => /^[-*]\s+/.test(l))) {
                          return (
                            <ul key={index} className="space-y-2.5 pl-1">
                              {lines.map((line, lIdx) => (
                                <li
                                  key={lIdx}
                                  className="flex items-start gap-2.5 text-sm sm:text-base text-slate-200 leading-relaxed"
                                >
                                  <Check
                                    className="w-4 h-4 text-[#10B981] shrink-0 mt-1"
                                    aria-hidden="true"
                                  />
                                  <span>{stripInlineMarkdown(line.replace(/^[-*]\s+/, ''))}</span>
                                </li>
                              ))}
                            </ul>
                          );
                        }
                        if (lines.length > 0 && lines.every((l) => /^\d+\.\s+/.test(l))) {
                          return (
                            <ol key={index} className="space-y-2.5 pl-5 list-decimal text-sm sm:text-base text-slate-200 leading-relaxed">
                              {lines.map((line, lIdx) => (
                                <li key={lIdx} className="pl-1">
                                  {stripInlineMarkdown(line.replace(/^\d+\.\s+/, ''))}
                                </li>
                              ))}
                            </ol>
                          );
                        }
                        return (
                          <p
                            key={index}
                            className="text-sm sm:text-base text-slate-200 leading-relaxed"
                          >
                            {stripInlineMarkdown(block)}
                          </p>
                        );
                      })}
                  </div>
                ) : (
                  <div className="space-y-5 border-t border-[#263449] pt-6">
                    {article.contentParagraphs.map((paragraph, index) => (
                      <p
                        key={index}
                        className="text-sm sm:text-base text-slate-200 leading-relaxed"
                      >
                        {paragraph}
                      </p>
                    ))}
                  </div>
                )}

                {article.offerMeta && (() => {
                  const offerMeta = article.offerMeta;
                  const expiresMs = offerMeta.offerExpiresAt ? Date.parse(offerMeta.offerExpiresAt) : NaN;
                  const isExpiredOrPaused =
                    Boolean(offerMeta.offerExpiredOrPaused) ||
                    !offerMeta.affiliateTrackingUrl ||
                    (Number.isFinite(expiresMs) && expiresMs <= Date.now());

                  return (
                    <div
                      className={`rounded-xl border p-5 sm:p-6 space-y-3 ${
                        isExpiredOrPaused
                          ? 'border-[#263449] bg-[#151F30]'
                          : 'border-[#10B981]/40 bg-[#151F30]'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <p className="text-xs font-semibold uppercase tracking-wide text-[#10B981]">
                            {offerMeta.providerName} · {offerMeta.productName}
                          </p>
                          <p className="text-xs text-[#94A3B8] leading-relaxed">
                            {offerMeta.disclosureText}
                          </p>
                        </div>

                        {!isExpiredOrPaused && offerMeta.affiliateTrackingUrl ? (
                          <a
                            href={offerMeta.affiliateTrackingUrl}
                            target="_blank"
                            rel="noopener noreferrer sponsored"
                            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold whitespace-nowrap transition-colors shadow-xs shrink-0"
                          >
                            <span>{offerMeta.ctaLabel}</span>
                            <ArrowRight className="w-4 h-4" aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="inline-flex items-center px-3.5 py-2 rounded-xl border border-[#263449] bg-[#1C293B] text-xs font-semibold text-slate-300 shrink-0">
                            Offer Paused or Expired
                          </span>
                        )}
                      </div>

                      {isExpiredOrPaused && (
                        <p className="text-xs text-slate-300 border-t border-[#263449] pt-2.5">
                          This partner promotion is currently paused or expired. Review the independent educational guide above or compare active U.S. options in{' '}
                          <a
                            href={getPathForPage(targetCategorySlug || 'blog')}
                            onClick={(e) => {
                              e.preventDefault();
                              onNavigate(targetCategorySlug || 'blog');
                            }}
                            className="text-[#10B981] font-semibold hover:underline"
                          >
                            {article.categoryLabel}
                          </a>
                          .
                        </p>
                      )}
                    </div>
                  );
                })()}

                {article.sourceReferences && article.sourceReferences.length > 0 && (
                  <div className="rounded-xl border border-[#263449] bg-[#1C293B] p-5 space-y-2.5">
                    <h2 className="font-display text-sm sm:text-base font-bold text-white">
                      Verified Official &amp; Public Source References
                    </h2>
                    <ul className="space-y-2 text-xs sm:text-sm text-[#94A3B8]">
                      {article.sourceReferences.map((ref) => (
                        <li key={ref.url} className="flex flex-wrap items-baseline gap-1.5">
                          <span className="font-semibold text-white">{ref.publisher}:</span>
                          <a
                            href={ref.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#10B981] hover:underline break-all"
                          >
                            {ref.title}
                          </a>
                          <span className="text-xs text-slate-400">({ref.publishedAt})</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Key Takeaways */}
                <div className="bg-[#1C293B] border border-[#263449] rounded-xl p-6 space-y-3">
                  <h2 className="font-display text-base sm:text-lg font-bold text-white">
                    Key Educational Takeaways
                  </h2>
                  <ul className="space-y-2.5">
                    {article.keyTakeaways.map((point) => (
                      <li key={point} className="flex items-start gap-2.5 text-sm text-slate-200">
                        <Check
                          className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Internal Links to Related Financial Categories & Guides */}
                {(relatedCategorySlugs.length > 0 || (article.internalLinks && article.internalLinks.length > 0)) && (
                  <div className="border-t border-[#263449] pt-6 space-y-4">
                    {relatedCategorySlugs.length > 0 && (
                      <div className="space-y-3">
                        <h2 className="font-display text-base font-bold text-white">
                          Related Financial Categories
                        </h2>
                        <div className="flex flex-wrap gap-2.5">
                          {relatedCategorySlugs.map((catSlug) => {
                            const cat = getCategoryBySlug(catSlug);
                            if (!cat) return null;
                            return (
                              <a
                                key={cat.slug}
                                href={getPathForPage(cat.slug)}
                                onClick={(e) => {
                                  e.preventDefault();
                                  onNavigate(cat.slug);
                                }}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1C293B] border border-[#263449] hover:border-[#10B981] text-xs sm:text-sm font-semibold text-white transition-colors"
                              >
                                <span>{cat.title}</span>
                                <ArrowRight className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                              </a>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {article.internalLinks && article.internalLinks.length > 0 && (
                      <div className="space-y-2.5">
                        <h3 className="font-display text-sm font-bold text-white">
                          Recommended FinovaX Resources
                        </h3>
                        <ul className="space-y-2">
                          {article.internalLinks.map((link) => {
                            const targetPage = parseLocationToPage(link.targetPath, '');
                            return (
                              <li key={`${link.targetPath}-${link.label}`} className="text-xs sm:text-sm">
                                <a
                                  href={link.targetPath}
                                  onClick={(e) => {
                                    if (targetPage !== 'not-found') {
                                      e.preventDefault();
                                      onNavigate(targetPage);
                                    }
                                  }}
                                  className="text-[#10B981] font-semibold hover:underline"
                                >
                                  {link.label}
                                </a>
                                {link.reason && (
                                  <span className="text-[#94A3B8]"> — {link.reason}</span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Article FAQs */}
                {article.faqs.length > 0 && (
                  <div className="space-y-4 pt-4 border-t border-[#263449]">
                    <h2 className="font-display text-xl font-bold text-white">
                      Frequently Asked Questions
                    </h2>
                    <div className="space-y-3">
                      {article.faqs.map((faq, idx) => {
                        const isOpen = openFaqIndex === idx;
                        return (
                          <div
                            key={faq.question}
                            className="border border-[#263449] bg-[#1C293B] rounded-xl overflow-hidden"
                          >
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                              className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-[#151F30] transition-colors cursor-pointer"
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
                )}

                {/* Educational Verification Reminder */}
                <div className="rounded-xl border border-[#263449] bg-[#1C293B] p-4 flex items-start gap-3 text-xs text-[#94A3B8]">
                  <Info className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="leading-relaxed">
                    Educational resource only. FinovaX does not provide personalized financial, legal, or tax advice—please review our{' '}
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
                    and confirm all terms directly with licensed providers.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#263449]">
                  <a
                    href={getPathForPage('blog')}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('blog');
                    }}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#94A3B8] hover:text-white"
                  >
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                    <span>All Financial Guides</span>
                  </a>

                  {targetCategorySlug && (
                    <a
                      href={getPathForPage(targetCategorySlug)}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(targetCategorySlug);
                      }}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold transition-colors shadow-xs"
                    >
                      <span>Explore {article.categoryLabel}</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            </article>

            {/* Sidebar: Related Articles */}
            <aside className="lg:col-span-4 space-y-6">
              {relatedArticles.length > 0 && (
                <div className="fintech-card p-6 space-y-4">
                  <h2 className="font-display text-lg font-bold text-white">
                    Related Articles
                  </h2>
                  <div className="space-y-4">
                    {relatedArticles.map((related) => (
                      <div
                        key={related.id}
                        className="pb-4 last:pb-0 border-b last:border-b-0 border-[#263449] space-y-1.5"
                      >
                        <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
                          <span className="font-semibold text-[#10B981]">
                            {related.categoryLabel}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{related.readTime}</span>
                        </div>
                        <h3 className="font-display text-sm font-bold text-white leading-snug">
                          <a
                            href={getPathForPage(`blog/${related.slug}`)}
                            onClick={(e) => {
                              e.preventDefault();
                              onNavigate(`blog/${related.slug}`);
                            }}
                            className="hover:text-[#10B981] transition-colors"
                          >
                            {related.title}
                          </a>
                        </h3>
                        <p className="text-xs text-[#94A3B8] line-clamp-2">{related.excerpt}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {targetCategorySlug && (
                <div className="bg-[#151F30] border border-[#263449] text-white rounded-2xl p-6 space-y-3 shadow-[0_12px_28px_rgba(0,0,0,0.35)]">
                  <p className="text-xs font-semibold text-[#10B981]">Category Hub</p>
                  <h2 className="font-display text-lg font-bold text-white">
                    Explore {article.categoryLabel}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#94A3B8] leading-relaxed">
                    Review comparison criteria, consumer checklists, and FAQs for {article.categoryLabel.toLowerCase()}.
                  </p>
                  <a
                    href={getPathForPage(targetCategorySlug)}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(targetCategorySlug);
                    }}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#10B981] hover:text-white transition-colors pt-1"
                  >
                    <span>Open {article.categoryLabel}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </a>
                </div>
              )}
            </aside>
          </div>
        </div>
      </section>

      <NewsletterSection onNavigate={onNavigate} />
    </div>
  );
}
