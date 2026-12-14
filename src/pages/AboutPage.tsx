import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { NewsletterSection } from '../components/NewsletterSection';
import { PageSlug } from '../types';
import { getPathForPage } from '../utils/router';

interface AboutPageProps {
  onNavigate: (page: PageSlug) => void;
}

export function AboutPage({ onNavigate }: AboutPageProps) {
  return (
    <div>
      <section className="bg-[#0A101C] text-white border-b border-[#263449]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-4">
          <Breadcrumbs
            items={[
              { label: 'Home', page: 'home' },
              { label: 'About FinovaX' },
            ]}
            onNavigate={onNavigate}
          />
          <p className="text-xs font-semibold text-[#10B981]">About FinovaX</p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white tracking-tight max-w-2xl text-balance">
            Built to make U.S. financial product comparisons clear and transparent.
          </h1>
          <p className="text-base text-[#94A3B8] leading-relaxed max-w-2xl">
            FinovaX is an independent financial education and comparison resource designed for United States consumers and small business owners researching credit, lending, insurance, and banking options.
          </p>
          <p className="text-xs font-semibold text-[#10B981] pt-1">
            Developed by Wajid Hussain
          </p>
        </div>
      </section>

      <section className="py-12 sm:py-16 bg-[#0B1220]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 fintech-card p-6 sm:p-8 space-y-5">
              <h2 className="font-display text-2xl font-bold text-white">
                Educational Purpose &amp; Provider Verification
              </h2>
              <p className="text-sm sm:text-base text-[#94A3B8] leading-relaxed">
                Comparing financial products across banks, credit unions, lenders, and insurers is often slowed down by fine print and inconsistent terminology. Our mission is to organize key decision criteria—fees, term lengths, reporting coverage, and eligibility rules—into a clear, readable structure.
              </p>
              <p className="text-sm sm:text-base text-[#94A3B8] leading-relaxed">
                All information, guides, and educational articles published on this website are provided strictly for informational purposes. FinovaX does not provide personalized financial advice, set rates, or guarantee approvals. Visitors should always verify current APRs, fees, and official disclosures directly with financial providers before applying.
              </p>
              <p className="text-sm sm:text-base text-[#94A3B8] leading-relaxed">
                Product comparison sections display only verified, active offers when available, keeping consumer research clearly separated from placeholder or demonstration content. Developed by Wajid Hussain.
              </p>
              <div className="pt-2 flex flex-wrap gap-3">
                <a
                  href={getPathForPage('credit-cards')}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('credit-cards');
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold transition-colors shadow-xs"
                >
                  <span>Explore Product Categories</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
                <a
                  href={getPathForPage('editorial-policy')}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('editorial-policy');
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[#263449] hover:border-[#10B981] bg-[#1C293B] text-white text-sm font-semibold transition-colors"
                >
                  <span>Read Editorial Policy</span>
                </a>
                <a
                  href={getPathForPage('contact')}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('contact');
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[#263449] hover:border-[#10B981] bg-[#1C293B] text-white text-sm font-semibold transition-colors"
                >
                  <span>Contact Us</span>
                </a>
              </div>
            </div>

            <div className="lg:col-span-5 fintech-card p-6 sm:p-8 space-y-5">
              <h2 className="font-display text-xl font-bold text-white">
                Core Editorial Principles
              </h2>
              <ul className="space-y-4">
                {[
                  {
                    title: 'Educational Only',
                    desc: 'Guides explain consumer credit, lending, insurance, and deposit concepts without offering personalized financial advice.',
                  },
                  {
                    title: 'Verified Listings Only',
                    desc: 'Comparison areas surface only active, verified partner records and show clear empty states when none are published.',
                  },
                  {
                    title: 'Verify Directly With Providers',
                    desc: 'Visitors are reminded on every category page to confirm current terms and eligibility directly with institutions.',
                  },
                  {
                    title: 'FinovaX Architecture',
                    desc: 'Developed by Wajid Hussain to pair transparent U.S. financial education with disciplined disclosure standards.',
                  },
                ].map((principle) => (
                  <li key={principle.title} className="flex items-start gap-3">
                    <CheckCircle2
                      className="w-5 h-5 text-[#10B981] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <h3 className="font-display text-sm font-bold text-white">
                        {principle.title}
                      </h3>
                      <p className="text-sm text-[#94A3B8] leading-relaxed">{principle.desc}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <NewsletterSection onNavigate={onNavigate} />
    </div>
  );
}
