import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Menu, X } from 'lucide-react';
import { PRODUCT_CATEGORIES } from '../data/categories';
import { PageSlug } from '../types';
import { getPathForPage } from '../utils/router';
import { CategoryIcon } from './CategoryIcon';
import { FinovaXLogo } from './FinovaXLogo';
import { ThemeToggleButton } from './ThemeToggleButton';
import { ThemeMode } from '../utils/theme';

interface HeaderProps {
  currentPage: PageSlug;
  onNavigate: (page: PageSlug) => void;
  onCompareClick: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export function Header({
  currentPage,
  onNavigate,
  onCompareClick,
  theme,
  onToggleTheme,
}: HeaderProps) {
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setCategoriesOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setCategoriesOpen(false);
        setMobileMenuOpen(false);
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

  const handleLinkClick = (page: PageSlug) => {
    setCategoriesOpen(false);
    setMobileMenuOpen(false);
    onNavigate(page);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#0A101C]/95 backdrop-blur-md border-b border-[#263449]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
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
          className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#94A3B8]"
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

        {/* Zone 3: Theme Toggle + 1 Primary Action + Mobile Drawer Toggle */}
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />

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
      )}
    </header>
  );
}
