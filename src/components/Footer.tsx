import { PRODUCT_CATEGORIES } from '../data/categories';
import { PageSlug } from '../types';
import { getPathForPage } from '../utils/router';
import { FinovaXLogo } from './FinovaXLogo';

interface FooterProps {
  onNavigate: (page: PageSlug) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  const go = (page: PageSlug) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    onNavigate(page);
  };

  return (
    <footer className="bg-[#0A101C] text-[#94A3B8] border-t border-[#263449]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10">
          {/* Brand Summary */}
          <div className="lg:col-span-4 space-y-4">
            <a
              href={getPathForPage('home')}
              onClick={go('home')}
              className="inline-flex items-center gap-2.5 focus:outline-none rounded-md"
            >
              <FinovaXLogo size="md" />
            </a>

            <p className="text-sm leading-relaxed text-[#94A3B8] max-w-sm">
              Independent U.S. financial education and product comparison hub built to help consumers evaluate credit cards, loans, mortgages, insurance, credit-building tools, and deposit accounts clearly.
            </p>

            <p className="text-xs font-semibold text-[#10B981] pt-1">
              Developed by Wajid Hussain
            </p>
          </div>

          {/* Product Categories */}
          <div className="lg:col-span-4">
            <h2 className="font-display text-sm font-semibold text-white mb-4">
              Product Categories
            </h2>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
              {PRODUCT_CATEGORIES.map((category) => (
                <li key={category.slug}>
                  <a
                    href={getPathForPage(category.slug)}
                    onClick={go(category.slug)}
                    className="text-[#94A3B8] hover:text-white transition-colors"
                  >
                    {category.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Editorial & Company */}
          <div className="lg:col-span-2">
            <h2 className="font-display text-sm font-semibold text-white mb-4">
              Company
            </h2>
            <ul className="space-y-2.5 text-sm">
              <li>
                <a href={getPathForPage('home')} onClick={go('home')} className="text-[#94A3B8] hover:text-white transition-colors">
                  Home
                </a>
              </li>
              <li>
                <a href={getPathForPage('blog')} onClick={go('blog')} className="text-[#94A3B8] hover:text-white transition-colors">
                  Blog &amp; Guides
                </a>
              </li>
              <li>
                <a href={getPathForPage('about')} onClick={go('about')} className="text-[#94A3B8] hover:text-white transition-colors">
                  About FinovaX
                </a>
              </li>
              <li>
                <a href={getPathForPage('contact')} onClick={go('contact')} className="text-[#94A3B8] hover:text-white transition-colors">
                  Contact Us
                </a>
              </li>
              <li>
                <a href={getPathForPage('editorial-policy')} onClick={go('editorial-policy')} className="text-[#94A3B8] hover:text-white transition-colors">
                  Editorial Policy
                </a>
              </li>
              <li>
                <a href="/admin" onClick={go('admin')} className="text-[#10B981] hover:underline transition-colors">
                  Admin Dashboard
                </a>
              </li>
            </ul>
          </div>

          {/* Legal & Compliance */}
          <div className="lg:col-span-2">
            <h2 className="font-display text-sm font-semibold text-white mb-4">
              Policies &amp; Legal
            </h2>
            <ul className="space-y-2.5 text-sm">
              <li>
                <a
                  href={getPathForPage('privacy')}
                  onClick={go('privacy')}
                  className="text-[#94A3B8] hover:text-white transition-colors"
                >
                  Privacy Policy
                </a>
              </li>
              <li>
                <a
                  href={getPathForPage('terms')}
                  onClick={go('terms')}
                  className="text-[#94A3B8] hover:text-white transition-colors"
                >
                  Terms &amp; Conditions
                </a>
              </li>
              <li>
                <a
                  href={getPathForPage('disclaimer')}
                  onClick={go('disclaimer')}
                  className="text-[#94A3B8] hover:text-white transition-colors"
                >
                  Disclaimer
                </a>
              </li>
              <li>
                <a
                  href={getPathForPage('affiliate-disclosure')}
                  onClick={go('affiliate-disclosure')}
                  className="text-[#94A3B8] hover:text-white transition-colors"
                >
                  Affiliate Disclosure
                </a>
              </li>
              <li>
                <a
                  href={getPathForPage('financial-content-policy')}
                  onClick={go('financial-content-policy')}
                  className="text-[#94A3B8] hover:text-white transition-colors"
                >
                  Content Policy
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 pt-8 border-t border-[#263449] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <p>
            © {new Date().getFullYear()} FinovaX. Developed by Wajid Hussain. United States Educational Resource.
          </p>
          <p>
            Not a lender, bank, or broker. Educational content only—verify terms directly with financial institutions.
          </p>
        </div>
      </div>
    </footer>
  );
}
