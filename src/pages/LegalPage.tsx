import { ArrowLeft } from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { LegalSection } from '../data/legal';
import { PageSlug } from '../types';
import { getPathForPage } from '../utils/router';

interface LegalPageProps {
  title: string;
  subtitle: string;
  updatedLabel: string;
  sections: LegalSection[];
  currentSlug: PageSlug;
  onNavigate: (page: PageSlug) => void;
}

const COMPLIANCE_LINKS: { slug: PageSlug; label: string }[] = [
  { slug: 'affiliate-disclosure', label: 'Affiliate Disclosure' },
  { slug: 'disclaimer', label: 'Financial Disclaimer' },
  { slug: 'editorial-policy', label: 'Editorial Policy' },
  { slug: 'financial-content-policy', label: 'Financial Content Policy' },
  { slug: 'privacy', label: 'Privacy Policy' },
  { slug: 'terms', label: 'Terms and Conditions' },
  { slug: 'about', label: 'About FinovaX' },
  { slug: 'contact', label: 'Contact Us' },
];

export function LegalPage({
  title,
  subtitle,
  updatedLabel,
  sections,
  currentSlug,
  onNavigate,
}: LegalPageProps) {
  return (
    <div className="bg-[#0B1220] text-[#F8FAFC]">
      <section className="bg-[#0A101C] text-white border-b border-[#263449]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 sm:py-14 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Breadcrumbs
              items={[
                { label: 'Home', page: 'home' },
                { label: title },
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

          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
            {title}
          </h1>
          <p className="text-base text-[#94A3B8] max-w-2xl leading-relaxed">{subtitle}</p>
          <p className="text-xs text-[#10B981] font-semibold">{updatedLabel}</p>
        </div>
      </section>

      <section className="py-12 sm:py-16 bg-[#0B1220]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <article className="lg:col-span-8 fintech-card p-6 sm:p-10 space-y-8">
              {sections.map((section) => (
                <section key={section.heading} className="space-y-3">
                  <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                    {section.heading}
                  </h2>
                  {section.paragraphs.map((paragraph, idx) => (
                    <p
                      key={idx}
                      className="text-sm sm:text-base text-[#94A3B8] leading-relaxed"
                    >
                      {paragraph}
                    </p>
                  ))}
                </section>
              ))}
            </article>

            <aside className="lg:col-span-4 fintech-card p-6 space-y-4">
              <h2 className="font-display text-base font-bold text-white">
                Compliance &amp; Editorial Policies
              </h2>
              <nav aria-label="Legal and Policy Navigation" className="flex flex-col gap-1.5 text-sm">
                {COMPLIANCE_LINKS.map((item) => (
                  <a
                    key={item.slug}
                    href={getPathForPage(item.slug)}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(item.slug);
                    }}
                    className={`text-left px-3.5 py-2.5 rounded-xl font-medium transition-colors ${
                      currentSlug === item.slug
                        ? 'bg-[#10B981] text-white shadow-xs'
                        : 'text-[#94A3B8] hover:bg-[#1C293B] hover:text-white'
                    }`}
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
            </aside>
          </div>
        </div>
      </section>
    </div>
  );
}
