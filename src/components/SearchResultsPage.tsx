import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Search, X } from 'lucide-react';
import { FinancialGuide, PageSlug } from '../types';
import { SearchContentType, SearchResultItem } from '../utils/search';
import { SearchHighlightText } from './SearchHighlightText';

interface SearchResultsPageProps {
  query: string;
  results: SearchResultItem[];
  onQueryChange: (nextQuery: string) => void;
  onClearSearch: () => void;
  onSelectResult: (item: SearchResultItem) => void;
  onBackToContent: () => void;
  onNavigate: (page: PageSlug) => void;
  onSelectGuide?: (guide: FinancialGuide) => void;
}

const FILTER_TABS: ('All' | SearchContentType)[] = [
  'All',
  'Article',
  'Category',
  'Financial Guide',
  'FAQ',
];

const SUGGESTED_TERMS = ['Personal Loans', 'Credit Cards', 'APR', 'Mortgages', 'FDIC'];

export function SearchResultsPage({
  query,
  results,
  onQueryChange,
  onClearSearch,
  onSelectResult,
  onBackToContent,
  onNavigate,
}: SearchResultsPageProps) {
  const [activeType, setActiveType] = useState<'All' | SearchContentType>('All');

  const counts = useMemo(() => {
    const map: Record<'All' | SearchContentType, number> = {
      All: results.length,
      Article: 0,
      Category: 0,
      'Financial Guide': 0,
      FAQ: 0,
    };
    for (const item of results) {
      map[item.contentType] += 1;
    }
    return map;
  }, [results]);

  const filteredResults = useMemo(() => {
    if (activeType === 'All') return results;
    return results.filter((item) => item.contentType === activeType);
  }, [results, activeType]);

  return (
    <div className="bg-[#0B1220] text-[#F8FAFC] min-h-[70vh]">
      <section className="bg-[#0A101C] border-b border-[#263449]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-5">
          <button
            type="button"
            onClick={onBackToContent}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#10B981] hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to browsing</span>
          </button>

          <div className="space-y-2">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              {query.trim()
                ? `Search Results for "${query.trim()}"`
                : 'Search FinovaX Financial Library'}
            </h1>
            <p className="text-sm text-[#94A3B8]">
              {query.trim()
                ? `Found ${results.length} matching ${results.length === 1 ? 'result' : 'results'} across published articles, financial categories, guides, and FAQs.`
                : 'Enter a keyword above to search published U.S. loans, credit cards, guides, and FAQs.'}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 max-w-2xl">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                placeholder="Search loans, credit cards, articles and financial guides..."
                aria-label="Refine search query"
                className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-[#1C293B] border border-[#263449] text-sm text-white placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#10B981]/40 focus:border-[#10B981]"
              />
              {query && (
                <button
                  type="button"
                  onClick={onClearSearch}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {query && (
              <button
                type="button"
                onClick={onClearSearch}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#263449] bg-[#151F30] hover:border-[#10B981] text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                <span>Clear Search</span>
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="py-10 sm:py-12">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-8">
          {results.length > 0 && (
            <div
              role="tablist"
              aria-label="Filter search results by content type"
              className="flex flex-wrap items-center gap-2"
            >
              {FILTER_TABS.map((tab) => {
                const count = counts[tab];
                if (tab !== 'All' && count === 0) return null;
                const active = activeType === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveType(tab)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#10B981] text-white shadow-xs'
                        : 'bg-[#151F30] border border-[#263449] text-[#94A3B8] hover:border-[#10B981] hover:text-white'
                    }`}
                  >
                    {tab} ({count})
                  </button>
                );
              })}
            </div>
          )}

          {filteredResults.length === 0 ? (
            <div className="fintech-card p-8 sm:p-10 text-center space-y-5">
              <div className="space-y-2">
                <h2 className="font-display text-xl font-bold text-white">
                  {query.trim()
                    ? `No results found for "${query.trim()}"`
                    : 'Start searching FinovaX'}
                </h2>
                <p className="text-sm text-[#94A3B8] max-w-lg mx-auto leading-relaxed">
                  {query.trim()
                    ? 'Try checking your spelling, searching a broader keyword (such as "loans", "APR", "credit", or "insurance"), or picking a popular topic below.'
                    : 'Type any financial topic in the search box above to find articles, categories, guides, and FAQs.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                {SUGGESTED_TERMS.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => onQueryChange(term)}
                    className="px-3.5 py-1.5 rounded-xl bg-[#1C293B] border border-[#263449] hover:border-[#10B981] text-xs font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer"
                  >
                    {term}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                {query.trim() && (
                  <button
                    type="button"
                    onClick={onClearSearch}
                    className="px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs sm:text-sm font-semibold cursor-pointer"
                  >
                    Clear Search
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onClearSearch();
                    onNavigate('blog');
                  }}
                  className="px-4 py-2 rounded-xl border border-[#263449] bg-[#1C293B] hover:border-[#10B981] text-white text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  Browse All Financial Guides
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredResults.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectResult(item)}
                  className="fintech-card-interactive p-6 text-left flex flex-col justify-between gap-4 cursor-pointer group"
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2.5 py-0.5 rounded-md bg-[#10B981]/15 text-[#10B981] font-semibold">
                        {item.contentType}
                      </span>
                      <span className="text-[#94A3B8] font-medium">{item.categoryLabel}</span>
                    </div>

                    <h2 className="font-display text-base sm:text-lg font-bold text-white leading-snug group-hover:text-[#10B981] transition-colors">
                      <SearchHighlightText text={item.title} query={query} />
                    </h2>

                    <p className="text-sm text-[#94A3B8] leading-relaxed">
                      <SearchHighlightText text={item.description} query={query} />
                    </p>
                  </div>

                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#10B981]">
                    <span>
                      {item.contentType === 'Category'
                        ? `Explore ${item.categoryLabel}`
                        : item.contentType === 'Financial Guide'
                        ? 'Open Financial Guide'
                        : item.contentType === 'FAQ'
                        ? 'View Answer in Context'
                        : 'Read Full Article'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
