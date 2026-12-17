import { FormEvent, useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, Lock, Menu, Search, X } from 'lucide-react';
import { PRODUCT_CATEGORIES } from '../data/categories';
import { PageSlug } from '../types';
import { getPathForPage } from '../utils/router';
import { SearchResultItem } from '../utils/search';
import { CategoryIcon } from './CategoryIcon';
import { FinovaXLogo } from './FinovaXLogo';
import { SearchHighlightText } from './SearchHighlightText';
import { ThemeToggleButton } from './ThemeToggleButton';
import { ThemeMode } from '../utils/theme';
import { ManagedOffer } from '../types/dashboard';

interface HeaderProps {
  currentPage: PageSlug;
  onNavigate: (page: PageSlug) => void;
  onCompareClick: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  searchQuery: string;
  searchResults: SearchResultItem[];
  onSearchQueryChange: (nextQuery: string) => void;
  onSearchSubmit: () => void;
  onSelectSearchResult: (item: SearchResultItem) => void;
  onClearSearch: () => void;
  verifiedOffers?: ManagedOffer[];
}

export function Header({
  currentPage,
  onNavigate,
  onCompareClick,
  theme,
  onToggleTheme,
  searchQuery,
  searchResults,
  onSearchQueryChange,
  onSearchSubmit,
  onSelectSearchResult,
  onClearSearch,
  verifiedOffers = [],
}: HeaderProps) {
  const nowMs = Date.now();
  const seenOfferIds = new Set<string>();
  const activeOffers = verifiedOffers.filter((o) => {
    if (!o || !o.id || seenOfferIds.has(o.id)) return false;
    if (o.status !== 'Active' || o.approvalStatus !== 'Approved') return false;
    if (o.expiresAt) {
      const expMs = Date.parse(o.expiresAt);
      if (Number.isFinite(expMs) && expMs <= nowMs) return false;
    }
    seenOfferIds.add(o.id);
    return true;
  });

  // Ensure continuous seamless track without gaps even with a single offer
  const baseOffers =
    activeOffers.length === 1
      ? [activeOffers[0], activeOffers[0], activeOffers[0], activeOffers[0]]
      : activeOffers;
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setCategoriesOpen(false);
      }
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setSearchFocused(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setCategoriesOpen(false);
        setMobileMenuOpen(false);
        setSearchFocused(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const isCategoryPage = PRODUCT_CATEGORIES.some((cat) => cat.slug === currentPage);
  const hasQuery = searchQuery.trim().length > 0;
  const showDropdown = searchFocused && hasQuery;
  const previewResults = searchResults.slice(0, 6);

  const handleLinkClick = (page: PageSlug) => {
    setCategoriesOpen(false);
    setMobileMenuOpen(false);
    setSearchFocused(false);
    onNavigate(page);
  };

  const handleSearchFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCategoriesOpen(false);
    setMobileMenuOpen(false);
    setSearchFocused(false);
    onSearchSubmit();
  };

  return (
    <header className="sticky top-0 z-40 bg-[#0A101C]/95 backdrop-blur-md border-b border-[#263449]">
      {/* Latest Offers Marquee Banner */}
      <div className="marquee-banner-strip bg-[#070D18] border-b border-[#263449] py-1.5 px-4 overflow-hidden relative text-xs font-medium transition-colors">
        <div className="max-w-[1200px] mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 overflow-hidden w-full">
            <span className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#10B981]/20 text-[#10B981] font-bold text-[11px] uppercase tracking-wider border border-[#10B981]/30">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse"></span>
              Live Offers
            </span>
            <div className="overflow-hidden whitespace-nowrap w-full relative">
              <div className="animate-marquee items-center gap-8 text-white font-medium">
                {activeOffers.length > 0 ? (
                  <>
                    {baseOffers.map((offer, idx) => (
                      <a
                        key={`track1-${offer.id}-${idx}`}
                        href={offer.affiliateUrl || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 hover:text-[#10B981] transition-colors focus:outline-none focus:underline"
                        title={`${offer.providerName}: ${offer.productName}`}
                      >
                        <span className="text-[#10B981]">⚡</span>
                        <strong className="font-bold text-inherit">{offer.providerName}</strong>
                        <span>— {offer.productName}</span>
                        {offer.commissionAmount && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                            {offer.commissionAmount}
                          </span>
                        )}
                      </a>
                    ))}
                    {baseOffers.map((offer, idx) => (
                      <a
                        key={`track2-${offer.id}-${idx}`}
                        href={offer.affiliateUrl || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-hidden="true"
                        tabIndex={-1}
                        className="inline-flex items-center gap-2 hover:text-[#10B981] transition-colors focus:outline-none focus:underline"
                        title={`${offer.providerName}: ${offer.productName}`}
                      >
                        <span className="text-[#10B981]">⚡</span>
                        <strong className="font-bold text-inherit">{offer.providerName}</strong>
                        <span>— {offer.productName}</span>
                        {offer.commissionAmount && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                            {offer.commissionAmount}
                          </span>
                        )}
                      </a>
                    ))}
                  </>
                ) : (
                  <span className="inline-flex items-center gap-2 text-slate-400">
                    ℹ️ FinovaX U.S. Financial Education & Partner Comparison Platform — Explore verified guides, APR breakdowns, and Schumer Box disclosures. (No active partner offers available right now).
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="shrink-0 flex items-center gap-1 text-[10px] text-slate-400 uppercase tracking-wider pl-2 sm:pl-4 border-l border-[#263449] marquee-disclosure whitespace-nowrap">
            <span className="hidden sm:inline">Ad Disclosure:</span>
            <span className="sm:hidden font-semibold">FTC Ad:</span>
            <span>Partner Links</span>
          </div>
        </div>
      </div>

      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 lg:gap-5">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href={getPathForPage('home')}
          onClick={(e) => {
            e.preventDefault();
            handleLinkClick('home');
          }}
          className="whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981] rounded-md"
        >
          <FinovaXLogo size="md" />
        </a>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label="Primary Navigation"
          className="hidden lg:flex items-center gap-4 xl:gap-6 text-sm font-medium text-[#94A3B8]"
        >
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              aria-expanded={categoriesOpen}
              aria-haspopup="true"
              onClick={() => setCategoriesOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1 py-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981] rounded ${
                isCategoryPage || categoriesOpen
                  ? 'text-white font-semibold'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <span>Categories</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-150 ${
                  categoriesOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {categoriesOpen && (
              <div
                role="menu"
                aria-label="Financial product categories"
                className="absolute left-0 top-full mt-2 w-[540px] bg-[#151F30] border border-[#263449] rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.4)] p-3 grid grid-cols-2 gap-1.5 z-50"
              >
                {PRODUCT_CATEGORIES.map((category) => {
                  const active = currentPage === category.slug;
                  return (
                    <a
                      key={category.slug}
                      role="menuitem"
                      href={getPathForPage(category.slug)}
                      onClick={(e) => {
                        e.preventDefault();
                        handleLinkClick(category.slug);
                      }}
                      className={`flex items-start gap-3 p-2.5 rounded-xl transition-colors ${
                        active
                          ? 'bg-[#10B981]/15 text-white'
                          : 'hover:bg-[#1C293B] text-slate-200'
                      }`}
                    >
                      <span className="mt-0.5 text-[#10B981] shrink-0">
                        <CategoryIcon slug={category.slug} className="w-4 h-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-white">
                          {category.title}
                        </span>
                        <span className="block text-xs text-[#94A3B8] truncate">
                          {category.tagline}
                        </span>
                      </span>
                    </a>
                  );
                })}
              </div>
            )}
          </div>

          <a
            href={getPathForPage('blog')}
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('blog');
            }}
            className={`py-2 whitespace-nowrap shrink-0 transition-colors hover:text-white ${
              currentPage === 'blog' || currentPage.startsWith('blog/')
                ? 'text-white font-semibold underline underline-offset-4 decoration-[#10B981]'
                : ''
            }`}
          >
            Financial Guides
          </a>

          <a
            href={getPathForPage('about')}
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('about');
            }}
            className={`py-2 whitespace-nowrap shrink-0 transition-colors hover:text-white ${
              currentPage === 'about'
                ? 'text-white font-semibold underline underline-offset-4 decoration-[#10B981]'
                : ''
            }`}
          >
            About Us
          </a>

          <a
            href={getPathForPage('editorial-policy')}
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('editorial-policy');
            }}
            className={`py-2 whitespace-nowrap shrink-0 transition-colors hover:text-white ${
              currentPage === 'editorial-policy'
                ? 'text-white font-semibold underline underline-offset-4 decoration-[#10B981]'
                : ''
            }`}
          >
            Editorial Policy
          </a>

          <a
            href={getPathForPage('contact')}
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('contact');
            }}
            className={`py-2 whitespace-nowrap shrink-0 transition-colors hover:text-white ${
              currentPage === 'contact'
                ? 'text-white font-semibold underline underline-offset-4 decoration-[#10B981]'
                : ''
            }`}
          >
            Contact
          </a>
        </nav>

        {/* Zone 3: Theme Toggle + Admin Login + Compare Action + Mobile Drawer Toggle */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />

          <a
            href={getPathForPage('admin')}
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('admin');
            }}
            className="hidden md:inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#34D399] border border-[#10B981]/50 bg-transparent hover:bg-[#10B981]/15 hover:border-[#10B981] hover:text-white rounded-xl transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981]"
          >
            <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Admin Login</span>
          </a>

          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onCompareClick();
            }}
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#10B981] hover:bg-[#059669] rounded-xl shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Compare Products
          </button>

          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-xl border border-[#263449] bg-[#151F30] text-white hover:bg-[#1C293B] transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Prominent Global Search Bar (Desktop & Mobile) */}
      <div className="border-t border-[#263449] bg-[#0B1220]/60">
        <div
          ref={searchContainerRef}
          className="relative max-w-[1200px] mx-auto px-4 sm:px-6 py-2.5"
        >
          <form
            role="search"
            aria-label="Search FinovaX"
            onSubmit={handleSearchFormSubmit}
            className="relative flex items-center gap-2"
          >
            <div className="relative flex-1">
              <button
                type="submit"
                aria-label="Submit search"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#10B981] transition-colors cursor-pointer"
              >
                <Search className="w-4 h-4" aria-hidden="true" />
              </button>

              <input
                type="search"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  onSearchQueryChange(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder="Search loans, credit cards, articles and financial guides..."
                aria-label="Search loans, credit cards, articles and financial guides"
                className="w-full pl-10 pr-24 py-2 rounded-xl bg-[#1C293B] border border-[#263449] text-xs sm:text-sm text-white placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#10B981]/40 focus:border-[#10B981]"
              />

              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {hasQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearSearch();
                      setSearchFocused(false);
                    }}
                    aria-label="Clear search"
                    className="p-1 rounded-lg text-[#94A3B8] hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-lg bg-[#10B981] hover:bg-[#059669] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Search
                </button>
              </div>
            </div>
          </form>

          {/* Live Search Results Dropdown */}
          {showDropdown && (
            <div
              role="region"
              aria-label="Search suggestions"
              className="absolute left-4 right-4 sm:left-6 sm:right-6 top-full mt-1.5 z-50 bg-[#151F30] border border-[#263449] rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.45)] overflow-hidden"
            >
              {previewResults.length === 0 ? (
                <div className="p-5 text-center space-y-2.5">
                  <p className="text-sm font-semibold text-white">
                    No matching content found for &ldquo;{searchQuery.trim()}&rdquo;
                  </p>
                  <p className="text-xs text-[#94A3B8]">
                    Try another keyword like &ldquo;Personal Loans&rdquo;, &ldquo;APR&rdquo;,
                    &ldquo;Credit Cards&rdquo;, &ldquo;Mortgages&rdquo;, or &ldquo;FDIC&rdquo;.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClearSearch();
                      setSearchFocused(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#263449] bg-[#1C293B] hover:border-[#10B981] text-xs font-semibold text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                    <span>Clear search</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="max-h-[60vh] overflow-y-auto divide-y divide-[#263449]/60">
                    {previewResults.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSearchFocused(false);
                          setMobileMenuOpen(false);
                          onSelectSearchResult(item);
                        }}
                        className="w-full px-4 py-3 text-left hover:bg-[#1C293B] transition-colors flex items-start justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <span className="px-2 py-0.5 rounded bg-[#10B981]/15 text-[#10B981] font-semibold">
                              {item.contentType}
                            </span>
                            <span className="text-[#94A3B8] font-medium">
                              {item.categoryLabel}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-white leading-snug truncate">
                            <SearchHighlightText text={item.title} query={searchQuery} />
                          </p>
                          <p className="text-xs text-[#94A3B8] line-clamp-2 leading-relaxed">
                            <SearchHighlightText text={item.description} query={searchQuery} />
                          </p>
                        </div>
                        <ArrowRight
                          className="w-4 h-4 text-[#10B981] shrink-0 mt-1"
                          aria-hidden="true"
                        />
                      </button>
                    ))}
                  </div>

                  <div className="px-4 py-2.5 bg-[#0A101C] border-t border-[#263449] flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSearchFocused(false);
                        onSearchSubmit();
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#10B981] hover:underline cursor-pointer"
                    >
                      <span>
                        View all {searchResults.length}{' '}
                        {searchResults.length === 1 ? 'result' : 'results'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onClearSearch();
                        setSearchFocused(false);
                      }}
                      className="text-xs font-medium text-[#94A3B8] hover:text-white cursor-pointer"
                    >
                      Clear search
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-[#263449] bg-[#0A101C] max-h-[82vh] overflow-y-auto">
          <div className="max-w-[1200px] mx-auto px-4 py-5 space-y-6">
            <div>
              <p className="text-xs font-semibold text-[#94A3B8] mb-2.5">
                Financial Product Categories
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {PRODUCT_CATEGORIES.map((category) => (
                  <a
                    key={category.slug}
                    href={getPathForPage(category.slug)}
                    onClick={(e) => {
                      e.preventDefault();
                      handleLinkClick(category.slug);
                    }}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                      currentPage === category.slug
                        ? 'bg-[#10B981]/20 text-white border border-[#10B981]/30'
                        : 'text-slate-200 hover:bg-[#151F30]'
                    }`}
                  >
                    <CategoryIcon
                      slug={category.slug}
                      className="w-4 h-4 shrink-0 text-[#10B981]"
                    />
                    <span>{category.title}</span>
                  </a>
                ))}
              </div>
            </div>

            <div className="border-t border-[#263449] pt-4">
              <p className="text-xs font-semibold text-[#94A3B8] mb-2.5">
                Company, Policies &amp; Disclosures
              </p>
              <div className="grid grid-cols-2 gap-2 text-sm">
                {[
                  { slug: 'home' as PageSlug, label: 'Home' },
                  { slug: 'blog' as PageSlug, label: 'Blog & Guides' },
                  { slug: 'about' as PageSlug, label: 'About Us' },
                  { slug: 'contact' as PageSlug, label: 'Contact Us' },
                  { slug: 'editorial-policy' as PageSlug, label: 'Editorial Policy' },
                  { slug: 'financial-content-policy' as PageSlug, label: 'Content Policy' },
                  { slug: 'affiliate-disclosure' as PageSlug, label: 'Affiliate Disclosure' },
                  { slug: 'disclaimer' as PageSlug, label: 'Disclaimer' },
                  { slug: 'privacy' as PageSlug, label: 'Privacy Policy' },
                  { slug: 'terms' as PageSlug, label: 'Terms & Conditions' },
                ].map((link) => (
                  <a
                    key={link.slug}
                    href={getPathForPage(link.slug)}
                    onClick={(e) => {
                      e.preventDefault();
                      handleLinkClick(link.slug);
                    }}
                    className="px-3 py-2 rounded-lg text-slate-300 hover:bg-[#151F30] font-medium"
                  >
                    {link.label}
                  </a>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <a
                href={getPathForPage('admin')}
                onClick={(e) => {
                  e.preventDefault();
                  handleLinkClick('admin');
                }}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-[#10B981]/50 bg-transparent hover:bg-[#10B981]/15 hover:border-[#10B981] text-[#34D399] hover:text-white text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981]"
              >
                <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Admin Login</span>
              </a>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onCompareClick();
                }}
                className="w-full py-3 px-4 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                Compare Financial Products
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
