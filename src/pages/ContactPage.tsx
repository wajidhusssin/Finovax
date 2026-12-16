import { FormEvent, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  MapPin,
  Send,
  Shield,
  UserCheck,
} from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { PageSlug } from '../types';
import { getPathForPage } from '../utils/router';

interface ContactPageProps {
  onNavigate: (page: PageSlug) => void;
}

const INQUIRY_TOPICS = [
  'Editorial Question',
  'Content Correction',
  'Affiliate & Compliance',
  'Partnership Inquiry',
  'General Feedback',
] as const;

export function ContactPage({ onNavigate }: ContactPageProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState<string>(INQUIRY_TOPICS[0]);
  const [message, setMessage] = useState('');
  const [websiteHoneypot, setWebsiteHoneypot] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submissionReceipt, setSubmissionReceipt] = useState<{
    referenceId: string;
    receivedAt: string;
  } | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedMessage = message.trim();

    if (trimmedName.length < 2) {
      setErrorMessage('Please enter your name (at least 2 characters).');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail)) {
      setErrorMessage('Please enter a valid email address so we can respond.');
      return;
    }

    if (trimmedMessage.length < 15) {
      setErrorMessage('Please enter a message of at least 15 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          topic,
          message: trimmedMessage,
          website: websiteHoneypot,
        }),
      });

      const data = (await response.json()) as {
        ok?: boolean;
        referenceId?: string;
        receivedAt?: string;
        error?: string;
      };

      if (!response.ok || !data.ok || !data.referenceId) {
        setErrorMessage(
          data.error || 'Unable to submit your inquiry right now. Please check your entries and try again.'
        );
        setIsSubmitting(false);
        return;
      }

      setSubmissionReceipt({
        referenceId: data.referenceId,
        receivedAt: data.receivedAt || new Date().toISOString(),
      });
      setName('');
      setEmail('');
      setMessage('');
    } catch {
      setErrorMessage(
        'Unable to reach the inquiry service. Please verify your connection and try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-[#0B1220] text-[#F8FAFC]">
      <section className="bg-[#0A101C] text-white border-b border-[#263449]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-4">
          <Breadcrumbs
            items={[
              { label: 'Home', page: 'home' },
              { label: 'Contact Us' },
            ]}
            onNavigate={onNavigate}
          />
          <p className="text-xs font-semibold text-[#10B981]">Contact FinovaX</p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white tracking-tight max-w-2xl text-balance">
            Editorial Inquiries, Corrections &amp; Compliance Contact
          </h1>
          <p className="text-base text-[#94A3B8] leading-relaxed max-w-2xl">
            Have a question about our U.S. financial guides, want to flag an editorial correction, or need clarification about our affiliate disclosures? Send us a message directly below.
          </p>
        </div>
      </section>

      <section className="py-12 sm:py-16 bg-[#0B1220]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: Working Contact Inquiry Form */}
            <div className="lg:col-span-7 fintech-card p-6 sm:p-8 space-y-6">
              <div className="space-y-2">
                <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                  Send an Inquiry to FinovaX
                </h2>
                <p className="text-sm text-[#94A3B8] leading-relaxed">
                  For your security, please do not include Social Security numbers, bank account numbers, or sensitive financial credentials in your message.
                </p>
              </div>

              {submissionReceipt ? (
                <div className="bg-[#1C293B] border border-[#10B981]/50 rounded-2xl p-6 space-y-4">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-6 h-6 text-[#10B981] shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-1">
                      <h3 className="font-display text-lg font-bold text-white">
                        Inquiry Received
                      </h3>
                      <p className="text-sm text-[#94A3B8] leading-relaxed">
                        Thank you for contacting FinovaX. Your message has been logged for editorial review.
                      </p>
                    </div>
                  </div>
                  <div className="bg-[#0B1220] border border-[#263449] rounded-xl p-4 text-xs space-y-1">
                    <p className="text-[#94A3B8]">
                      Reference ID:{' '}
                      <span className="font-mono font-semibold text-white">
                        {submissionReceipt.referenceId}
                      </span>
                    </p>
                    <p className="text-[#94A3B8]">
                      Logged:{' '}
                      <span className="font-mono text-slate-300">
                        {new Date(submissionReceipt.receivedAt).toLocaleString()}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSubmissionReceipt(null)}
                    className="px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Send Another Inquiry
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate className="space-y-5">
                  {/* Honeypot anti-spam field */}
                  <div className="hidden" aria-hidden="true">
                    <label htmlFor="contact-website">Leave blank</label>
                    <input
                      id="contact-website"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={websiteHoneypot}
                      onChange={(e) => setWebsiteHoneypot(e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="contact-name" className="block text-xs font-semibold text-slate-200">
                        Your Name
                      </label>
                      <input
                        id="contact-name"
                        type="text"
                        required
                        maxLength={100}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Full name"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#263449] bg-[#1C293B] text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/40"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="contact-email" className="block text-xs font-semibold text-slate-200">
                        Email Address
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        required
                        maxLength={160}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#263449] bg-[#1C293B] text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/40"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="contact-topic" className="block text-xs font-semibold text-slate-200">
                      Inquiry Topic
                    </label>
                    <select
                      id="contact-topic"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#263449] bg-[#1C293B] text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/40"
                    >
                      {INQUIRY_TOPICS.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="contact-message" className="block text-xs font-semibold text-slate-200">
                      Message
                    </label>
                    <textarea
                      id="contact-message"
                      rows={5}
                      required
                      maxLength={3000}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Describe your editorial question, correction suggestion, or compliance inquiry..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#263449] bg-[#1C293B] text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#10B981]/40"
                    />
                  </div>

                  {errorMessage && (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-4 py-3 text-xs sm:text-sm font-medium text-rose-200"
                    >
                      {errorMessage}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <p className="text-xs text-[#94A3B8]">
                      Covered by our{' '}
                      <a
                        href={getPathForPage('privacy')}
                        onClick={(e) => {
                          e.preventDefault();
                          onNavigate('privacy');
                        }}
                        className="text-[#10B981] hover:underline font-semibold"
                      >
                        Privacy Policy
                      </a>
                      .
                    </p>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer shadow-xs"
                    >
                      <Send className="w-4 h-4" aria-hidden="true" />
                      <span>{isSubmitting ? 'Submitting...' : 'Submit Inquiry'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Right: Ownership, Market & Policy Details */}
            <aside className="lg:col-span-5 space-y-5">
              <div className="fintech-card p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-white">
                  Platform Ownership &amp; Scope
                </h2>
                <div className="space-y-4 text-sm text-[#94A3B8]">
                  <div className="flex items-start gap-3">
                    <UserCheck className="w-4 h-4 text-[#10B981] shrink-0 mt-1" aria-hidden="true" />
                    <div>
                      <p className="font-semibold text-white">Publisher &amp; Developer</p>
                      <p>FinovaX — Developed by Wajid Hussain</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <MapPin className="w-4 h-4 text-[#10B981] shrink-0 mt-1" aria-hidden="true" />
                    <div>
                      <p className="font-semibold text-white">Coverage Scope</p>
                      <p>United States Consumer &amp; Small Business Finance Education</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Shield className="w-4 h-4 text-[#10B981] shrink-0 mt-1" aria-hidden="true" />
                    <div>
                      <p className="font-semibold text-white">Account &amp; Lending Inquiries</p>
                      <p className="leading-relaxed">
                        FinovaX is an educational publisher—not a lender, bank, or insurer. For questions about an active loan or card application, contact the financial institution directly.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="fintech-card p-6 space-y-3">
                <h2 className="font-display text-base font-bold text-white">
                  Disclosures &amp; Policies
                </h2>
                <div className="flex flex-wrap gap-2 text-xs">
                  {[
                    { slug: 'editorial-policy' as PageSlug, label: 'Editorial Policy' },
                    { slug: 'financial-content-policy' as PageSlug, label: 'Content Policy' },
                    { slug: 'disclaimer' as PageSlug, label: 'Disclaimer' },
                    { slug: 'affiliate-disclosure' as PageSlug, label: 'Affiliate Disclosure' },
                    { slug: 'privacy' as PageSlug, label: 'Privacy Policy' },
                    { slug: 'terms' as PageSlug, label: 'Terms & Conditions' },
                  ].map((item) => (
                    <a
                      key={item.slug}
                      href={getPathForPage(item.slug)}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(item.slug);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#1C293B] border border-[#263449] hover:border-[#10B981] text-slate-200 font-medium transition-colors"
                    >
                      {item.label}
                    </a>
                  ))}
                </div>
                <div className="pt-2">
                  <a
                    href={getPathForPage('blog')}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('blog');
                    }}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#10B981] hover:underline"
                  >
                    <BookOpen className="w-4 h-4" aria-hidden="true" />
                    <span>Browse Financial Education Library</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </section>
    </div>
  );
}
