import { ArrowLeft, BookOpen, Compass } from 'lucide-react';
import { PRODUCT_CATEGORIES } from '../data/categories';
import { PageSlug } from '../types';
import { getPathForPage } from '../utils/router';

interface NotFoundPageProps {
  onNavigate: (page: PageSlug) => void;
}

export function NotFoundPage({ onNavigate }: NotFoundPageProps) {
  return (
    <div className="bg-[#0B1220] text-[#F8FAFC] py-16 sm:py-24">
      <div className="max-w-[820px] mx-auto px-4 sm:px-6 text-center space-y-8">
        <div className="w-14 h-14 rounded-2xl bg-[#151F30] border border-[#263449] text-[#10B981] flex items-center justify-center mx-auto">
          <Compass className="w-7 h-7" aria-hidden="true" />
        </div>

        <div className="space-y-3">
          <p className="text-xs font-mono font-semibold text-[#10B981]">HTTP 404 · Page Not Found</p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
            We couldn&apos;t find that page on FinovaX
          </h1>
          <p className="text-sm sm:text-base text-[#94A3B8] max-w-xl mx-auto leading-relaxed">
            The URL may have moved or contains a typo. Explore our U.S. financial categories, educational guides, or return to the homepage below.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <a
            href={getPathForPage('home')}
            onClick={(e) => {
              e.preventDefault();
              onNavigate('home');
            }}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold transition-colors shadow-xs"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Home</span>
          </a>
          <a
            href={getPathForPage('blog')}
            onClick={(e) => {
              e.preventDefault();
              onNavigate('blog');
            }}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[#263449] hover:border-[#10B981] bg-[#151F30] text-white text-sm font-semibold transition-colors"
          >
            <BookOpen className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
            <span>Browse Financial Guides</span>
          </a>
        </div>

        <div className="pt-8 border-t border-[#263449] text-left">
          <h2 className="font-display text-sm font-semibold text-white mb-4 text-center">
            Popular Financial Categories
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {PRODUCT_CATEGORIES.map((category) => (
              <a
                key={category.slug}
                href={getPathForPage(category.slug)}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(category.slug);
                }}
                className="px-3.5 py-2.5 rounded-xl bg-[#151F30] border border-[#263449] hover:border-[#10B981] text-xs font-semibold text-slate-200 hover:text-white text-center transition-colors"
              >
                {category.shortTitle}
              </a>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
