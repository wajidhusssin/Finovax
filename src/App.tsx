/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Footer } from './components/Footer';
import { GuideModal } from './components/GuideModal';
import { Header } from './components/Header';
import { SearchResultsPage } from './components/SearchResultsPage';
import { OfferInspectMode } from './components/VerifiedOfferCard';
import { VerifiedOfferModal } from './components/VerifiedOfferModal';
import {
  AFFILIATE_DISCLOSURE_SECTIONS,
  DISCLAIMER_SECTIONS,
  EDITORIAL_POLICY_SECTIONS,
  FINANCIAL_CONTENT_POLICY_SECTIONS,
  PRIVACY_POLICY_SECTIONS,
  TERMS_CONDITIONS_SECTIONS,
} from './data/legal';
import { AboutPage } from './pages/AboutPage';
import { ArticleDetailPage } from './pages/ArticleDetailPage';
import { BlogPage } from './pages/BlogPage';
import { CategoryPage } from './pages/CategoryPage';
import { ContactPage } from './pages/ContactPage';
import { HomePage } from './pages/HomePage';
import { LegalPage } from './pages/LegalPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { OwnerDashboardPage } from './pages/OwnerDashboardPage';
import { OwnerLoginPage } from './pages/OwnerLoginPage';
import {
  EmailVerificationPendingState,
  isProductionEnvironment,
  signOutOwnerSession,
  subscribeToOwnerAuth,
} from './services/authService';
import {
  PublicPublishedAutopilotArticle,
  fetchPublicPublishedAutopilotArticles,
} from './services/autopilotService';
import { listVerifiedPublicOffers } from './services/database/offerRepository';
import { getFirebaseConfigStatus } from './services/firebase/firebaseConfig';
import { FinancialGuide, PageSlug, ProductCategorySlug } from './types';
import { DemoOwnerSession, ManagedOffer } from './types/dashboard';
import {
  getArticleSlugFromPage,
  getPathForPage,
  isAdminPage,
  parseLocationToPage,
  PRODUCT_SLUGS,
} from './utils/router';
import { applySeoTags } from './utils/seo';
import { SearchResultItem, buildPublicSearchResults } from './utils/search';
import {
  ThemeMode,
  applyThemeToDocument,
  getStoredTheme,
  saveThemePreference,
} from './utils/theme';

export default function App() {
  const [currentPage, setCurrentPage] = useState<PageSlug>(() =>
    parseLocationToPage(window.location.pathname, window.location.hash)
  );
  const [ownerSession, setOwnerSession] = useState<DemoOwnerSession | null>(null);
  const [authRejectionError, setAuthRejectionError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [verificationPending, setVerificationPending] =
    useState<EmailVerificationPendingState | null>(null);
  const [activeGuide, setActiveGuide] = useState<FinancialGuide | null>(null);
  const [verifiedOffers, setVerifiedOffers] = useState<ManagedOffer[]>([]);
  const [isLoadingOffers, setIsLoadingOffers] = useState(false);
  const [activeOfferState, setActiveOfferState] = useState<{
    offer: ManagedOffer;
    mode: OfferInspectMode;
  } | null>(null);
  const [publishedAutopilotArticles, setPublishedAutopilotArticles] = useState<
    PublicPublishedAutopilotArticle[]
  >([]);
  const [isLoadingAutopilotArticles, setIsLoadingAutopilotArticles] = useState(true);
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  const searchResults = useMemo(
    () => buildPublicSearchResults(searchQuery, publishedAutopilotArticles),
    [searchQuery, publishedAutopilotArticles]
  );

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      saveThemePreference(next);
      return next;
    });
  }, []);

  // Normalize legacy #/... URLs to clean pathname URLs for SEO/canonical consistency
  useEffect(() => {
    if (window.location.hash.startsWith('#/')) {
      const parsed = parseLocationToPage(window.location.pathname, window.location.hash);
      if (parsed !== 'not-found') {
        window.history.replaceState({}, '', getPathForPage(parsed));
        setCurrentPage(parsed);
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchPublicPublishedAutopilotArticles().then((items) => {
      if (cancelled) return;
      setPublishedAutopilotArticles(items);
      setIsLoadingAutopilotArticles(false);
    });
    return () => {
      cancelled = true;
    };
  }, [currentPage]);

  useEffect(() => {
    const slug = getArticleSlugFromPage(currentPage);
    if (slug && isLoadingAutopilotArticles) {
      return;
    }
    applySeoTags(currentPage, publishedAutopilotArticles);
  }, [currentPage, publishedAutopilotArticles, isLoadingAutopilotArticles]);

  useEffect(() => {
    const handleLocationChange = () => {
      setCurrentPage(parseLocationToPage(window.location.pathname, window.location.hash));
    };
    window.addEventListener('hashchange', handleLocationChange);
    window.addEventListener('popstate', handleLocationChange);
    return () => {
      window.removeEventListener('hashchange', handleLocationChange);
      window.removeEventListener('popstate', handleLocationChange);
    };
  }, []);

  useEffect(() => {
    const firebaseConfigured = getFirebaseConfigStatus().configured;
    const unsubscribe = subscribeToOwnerAuth(
      (firebaseSession) => {
        if (firebaseSession) {
          setAuthRejectionError(null);
          setVerificationPending(null);
          setOwnerSession(firebaseSession);
        } else if (firebaseConfigured) {
          setOwnerSession(null);
        }
      },
      (rejectionReason) => {
        setOwnerSession(null);
        setAuthRejectionError(rejectionReason);
      },
      (pendingState) => {
        setVerificationPending(pendingState);
      }
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (isAdminPage(currentPage) || currentPage === 'not-found') return;
    let cancelled = false;
    setIsLoadingOffers(true);
    void listVerifiedPublicOffers().then((result) => {
      if (cancelled) return;
      setVerifiedOffers(result.offers);
      setIsLoadingOffers(false);
    });
    return () => {
      cancelled = true;
    };
  }, [currentPage, ownerSession]);

  const navigate = useCallback((page: PageSlug) => {
    const nextPath = getPathForPage(page);
    if (window.location.pathname !== nextPath || window.location.hash) {
      window.history.pushState({}, '', nextPath);
    }
    setIsSearchOpen(false);
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSearchSubmit = useCallback(() => {
    setIsSearchOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleClearSearch = useCallback(() => {
    setSearchQuery('');
  }, []);

  const handleSelectSearchResult = useCallback(
    (item: SearchResultItem) => {
      setIsSearchOpen(false);
      if (item.guide) {
        setActiveGuide(item.guide);
        return;
      }
      if (item.page) {
        navigate(item.page);
      }
    },
    [navigate]
  );

  const handleHeaderCompareClick = useCallback(() => {
    if (currentPage === 'home') {
      const el = document.getElementById('comparison-explorer');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    navigate('credit-cards');
  }, [currentPage, navigate]);

  const handleInspectOffer = useCallback((offer: ManagedOffer, mode: OfferInspectMode) => {
    setActiveOfferState({ offer, mode });
  }, []);

  if (isAdminPage(currentPage)) {
    if (!ownerSession) {
      return (
        <OwnerLoginPage
          externalError={authRejectionError}
          externalNotice={sessionNotice}
          externalVerificationPending={verificationPending}
          onClearExternalState={() => {
            setAuthRejectionError(null);
            setSessionNotice(null);
            setVerificationPending(null);
          }}
          onAuthenticated={(session) => {
            if (
              (getFirebaseConfigStatus().configured || isProductionEnvironment()) &&
              session.authMode !== 'firebase'
            ) {
              return;
            }
            setAuthRejectionError(null);
            setSessionNotice(null);
            setVerificationPending(null);
            setOwnerSession(session);
          }}
          onBackToSite={() => navigate('home')}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      );
    }

    const firebaseConfigured = getFirebaseConfigStatus().configured;
    const isProductionRuntime = isProductionEnvironment();
    if ((firebaseConfigured || isProductionRuntime) && ownerSession.authMode !== 'firebase') {
      return (
        <OwnerLoginPage
          externalError="Demo Mode sessions are disabled in production and when Firebase Authentication is active."
          externalNotice={sessionNotice}
          externalVerificationPending={verificationPending}
          onClearExternalState={() => {
            setAuthRejectionError(null);
            setSessionNotice(null);
            setVerificationPending(null);
          }}
          onAuthenticated={(session) => {
            if (session.authMode !== 'firebase') {
              return;
            }
            setAuthRejectionError(null);
            setSessionNotice(null);
            setVerificationPending(null);
            setOwnerSession(session);
          }}
          onBackToSite={() => navigate('home')}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      );
    }

    return (
      <OwnerDashboardPage
        session={ownerSession}
        onSignOut={(reason) => {
          void signOutOwnerSession();
          setOwnerSession(null);
          setAuthRejectionError(null);
          setVerificationPending(null);
          setSessionNotice(
            reason === 'inactivity'
              ? 'You were automatically signed out due to inactivity. Sign in again to resume managing FinovaX.'
              : null
          );
        }}
        onNavigatePublic={(page) => navigate(page)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  const isCategorySlug = (slug: PageSlug): slug is ProductCategorySlug =>
    PRODUCT_SLUGS.includes(slug as ProductCategorySlug);

  const articleSlug = getArticleSlugFromPage(currentPage);

  return (
    <div className="min-h-screen flex flex-col bg-[#0B1220] text-[#F8FAFC]">
      <Header
        currentPage={currentPage}
        onNavigate={navigate}
        onCompareClick={handleHeaderCompareClick}
        theme={theme}
        onToggleTheme={toggleTheme}
        searchQuery={searchQuery}
        searchResults={searchResults}
        onSearchQueryChange={setSearchQuery}
        onSearchSubmit={handleSearchSubmit}
        onSelectSearchResult={handleSelectSearchResult}
        onClearSearch={handleClearSearch}
        verifiedOffers={verifiedOffers}
      />

      <main className="flex-1">
        {isSearchOpen ? (
          <SearchResultsPage
            query={searchQuery}
            results={searchResults}
            onQueryChange={setSearchQuery}
            onClearSearch={handleClearSearch}
            onSelectResult={handleSelectSearchResult}
            onBackToContent={() => setIsSearchOpen(false)}
            onNavigate={navigate}
          />
        ) : (
          <>
        {currentPage === 'home' && (
          <HomePage
            verifiedOffers={verifiedOffers}
            extraArticles={publishedAutopilotArticles}
            isLoadingOffers={isLoadingOffers}
            onNavigate={navigate}
            onSelectGuide={setActiveGuide}
            onInspectOffer={handleInspectOffer}
          />
        )}

        {isCategorySlug(currentPage) && (
          <CategoryPage
            slug={currentPage}
            verifiedOffers={verifiedOffers}
            extraArticles={publishedAutopilotArticles}
            isLoadingOffers={isLoadingOffers}
            onNavigate={navigate}
            onInspectOffer={handleInspectOffer}
            onSelectGuide={setActiveGuide}
          />
        )}

        {currentPage === 'blog' && (
          <BlogPage
            extraArticles={publishedAutopilotArticles}
            onNavigate={navigate}
            onSelectGuide={setActiveGuide}
          />
        )}

        {articleSlug && (
          <ArticleDetailPage
            slug={articleSlug}
            extraArticles={publishedAutopilotArticles}
            isLoadingExtra={isLoadingAutopilotArticles}
            onNavigate={navigate}
          />
        )}

        {currentPage === 'about' && <AboutPage onNavigate={navigate} />}

        {currentPage === 'contact' && <ContactPage onNavigate={navigate} />}

        {currentPage === 'privacy' && (
          <LegalPage
            title="Privacy Policy"
            subtitle="Educational privacy practices, inquiry data handling, cookie disclosures, and data protection standards for FinovaX."
            updatedLabel="Last Updated: December 17, 2026 · FinovaX Policy (Developed by Wajid Hussain)"
            sections={PRIVACY_POLICY_SECTIONS}
            currentSlug="privacy"
            onNavigate={navigate}
          />
        )}

        {currentPage === 'terms' && (
          <LegalPage
            title="Terms and Conditions"
            subtitle="Educational terms governing the use of FinovaX and mandatory provider term verification."
            updatedLabel="Last Updated: December 17, 2026 · U.S. Educational Resource"
            sections={TERMS_CONDITIONS_SECTIONS}
            currentSlug="terms"
            onNavigate={navigate}
          />
        )}

        {currentPage === 'disclaimer' && (
          <LegalPage
            title="Financial Disclaimer"
            subtitle="Important clarification distinguishing general consumer financial education from personalized financial, legal, or tax advice."
            updatedLabel="Last Updated: December 17, 2026 · Educational Use Only"
            sections={DISCLAIMER_SECTIONS}
            currentSlug="disclaimer"
            onNavigate={navigate}
          />
        )}

        {currentPage === 'affiliate-disclosure' && (
          <LegalPage
            title="Affiliate Disclosure"
            subtitle="Clear explanation of our editorial independence and FTC-aligned disclosure standards."
            updatedLabel="Last Updated: December 17, 2026 · FTC Transparency Notice"
            sections={AFFILIATE_DISCLOSURE_SECTIONS}
            currentSlug="affiliate-disclosure"
            onNavigate={navigate}
          />
        )}

        {currentPage === 'editorial-policy' && (
          <LegalPage
            title="Editorial Policy"
            subtitle="How FinovaX researches, fact-checks, and maintains independent U.S. personal finance education."
            updatedLabel="Last Updated: December 17, 2026 · FinovaX Research Desk"
            sections={EDITORIAL_POLICY_SECTIONS}
            currentSlug="editorial-policy"
            onNavigate={navigate}
          />
        )}

        {currentPage === 'financial-content-policy' && (
          <LegalPage
            title="Financial Content Policy"
            subtitle="Consumer-protection rules governing YMYL accuracy, fee transparency, and advertising separation across FinovaX."
            updatedLabel="Last Updated: December 17, 2026 · Content Integrity Standards"
            sections={FINANCIAL_CONTENT_POLICY_SECTIONS}
            currentSlug="financial-content-policy"
            onNavigate={navigate}
          />
        )}

        {currentPage === 'not-found' && <NotFoundPage onNavigate={navigate} />}
          </>
        )}
      </main>

      <Footer onNavigate={navigate} />

      <GuideModal
        guide={activeGuide}
        onClose={() => setActiveGuide(null)}
        onNavigateCategory={(slug) => navigate(slug)}
      />

      <VerifiedOfferModal
        offer={activeOfferState?.offer ?? null}
        onClose={() => setActiveOfferState(null)}
        onNavigate={navigate}
      />
    </div>
  );
}
