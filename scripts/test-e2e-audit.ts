import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const PROD_STORE_PATH = path.join(REPO_ROOT, 'server-data', 'autopilot-store.json');
const PROD_CONTACT_PATH = path.join(REPO_ROOT, 'server-data', 'contact-inquiries.jsonl');
const PROD_RULES_PATH = path.join(REPO_ROOT, 'firestore.rules');
const DRAFT_RULES_PATH = path.join(REPO_ROOT, 'DRAFT_firestore.rules');

function snapshotFile(filePath: string) {
  const exists = fs.existsSync(filePath);
  return {
    exists,
    hash: exists ? crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex') : null,
    size: exists ? fs.statSync(filePath).size : null,
  };
}

const prodStoreBefore = snapshotFile(PROD_STORE_PATH);
const prodContactBefore = snapshotFile(PROD_CONTACT_PATH);
const prodRulesBefore = snapshotFile(PROD_RULES_PATH);
const draftRulesBefore = snapshotFile(DRAFT_RULES_PATH);

const TEMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'finovax-e2e-audit-'));
const TEMP_STORE_PATH = path.join(TEMP_DIR, 'e2e-autopilot-store.json');
const TEMP_CONTACT_PATH = path.join(TEMP_DIR, 'e2e-contact-inquiries.jsonl');
process.env.FINOVAX_AUTOPILOT_STORE_PATH = TEMP_STORE_PATH;
process.env.FINOVAX_CONTACT_LOG_PATH = TEMP_CONTACT_PATH;
delete process.env.GEMINI_API_KEY;
delete process.env.VITE_FIREBASE_PROJECT_ID;
delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
delete process.env.FIREBASE_SERVICE_ACCOUNT_PATH;

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close();
        reject(new Error('Failed to allocate ephemeral port.'));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

async function waitForServer(url: string, timeoutMs = 15000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status > 0) return;
    } catch {
      // Wait for server startup
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for E2E server at ${url}`);
}

async function runE2EAudit() {
  let passed = 0;
  const pass = (label: string) => {
    passed += 1;
    console.log(`  [PASS] ${label}`);
  };

  try {
    // 1. Router, Theme Parity, Freshness & Search Utility Verification
    console.log('\n1. E2E Audit: Routing, Theme Parity, Freshness & Search');
    const router = await import('../src/utils/router.ts');
    const themeUtil = await import('../src/utils/theme.ts');
    const searchUtil = await import('../src/utils/search.ts');
    const freshnessUtil = await import('../src/utils/articleFreshness.ts');

    assert.equal(router.parseLocationToPage('/', ''), 'home');
    assert.equal(router.parseLocationToPage('/credit-cards', ''), 'credit-cards');
    assert.equal(router.parseLocationToPage('/admin', ''), 'admin');
    assert.equal(router.parseLocationToPage('/owner/', ''), 'admin');
    assert.equal(router.parseLocationToPage('/', '#/personal-loans'), 'personal-loans');
    assert.equal(router.parseLocationToPage('/blog/valid-slug-2026', ''), 'blog/valid-slug-2026');
    assert.equal(router.parseLocationToPage('/does-not-exist-xyz', ''), 'not-found');
    assert.equal(router.isAdminPage('admin'), true);
    assert.equal(router.isAdminPage('owner'), true);
    assert.equal(router.isAdminPage('home'), false);

    // Theme default parity between index.html and theme.ts
    const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
    assert.match(indexHtml, /saved === 'light' \? 'light' : 'dark'/);
    assert.equal(themeUtil.getStoredTheme(), 'dark');

    // Freshness 10-day boundary & search isolation
    const freshDate = new Date(Date.now() - 2 * 24 * 3600_000).toISOString();
    const expiredDate = new Date(Date.now() - 12 * 24 * 3600_000).toISOString();
    assert.equal(freshnessUtil.isArticleFreshForPublicDisplay(freshDate), true);
    assert.equal(freshnessUtil.isArticleFreshForPublicDisplay(expiredDate), false);

    const searchResults = searchUtil.buildPublicSearchResults('APR', [
      {
        id: 'fresh-1',
        slug: 'fresh-apr-guide',
        title: 'Fresh APR Guide',
        seoTitle: 'Fresh APR Guide | FinovaX',
        seoDescription: 'Comparing personal loan APR disclosures.',
        excerpt: 'Comparing personal loan APR disclosures',
        categoryLabel: 'Personal Loans',
        categorySlug: 'personal-loans',
        readTime: '5 min read',
        publishedAt: freshDate,
        authorName: 'FinovaX',
        authorRole: 'Research Desk',
        contentParagraphs: ['Educational APR overview'],
        keyTakeaways: ['Confirm terms'],
        faqs: [],
      },
      {
        id: 'old-1',
        slug: 'expired-apr-guide',
        title: 'Expired APR Guide Should Never Surface',
        seoTitle: 'Expired APR Guide | FinovaX',
        seoDescription: 'Expired >10 days.',
        excerpt: 'Expired >10 days',
        categoryLabel: 'Personal Loans',
        categorySlug: 'personal-loans',
        readTime: '5 min read',
        publishedAt: expiredDate,
        authorName: 'FinovaX',
        authorRole: 'Research Desk',
        contentParagraphs: ['Old article'],
        keyTakeaways: ['Old'],
        faqs: [],
      },
    ]);
    const seoUtil = await import('../src/utils/seo.ts');
    const seoArticleConfig = seoUtil.getSeoForPage('blog/fresh-apr-guide', [
      {
        id: 'fresh-1',
        slug: 'fresh-apr-guide',
        title: 'Fresh APR Guide',
        seoTitle: 'Fresh APR Guide | FinovaX',
        seoDescription: 'Comparing personal loan APR disclosures.',
        excerpt: 'Comparing personal loan APR disclosures',
        categoryLabel: 'Personal Loans',
        categorySlug: 'personal-loans',
        readTime: '5 min read',
        publishedAt: freshDate,
        lastReviewedAt: freshDate,
        authorName: 'FinovaX Editorial Team',
        authorRole: 'Research Desk',
        reviewerName: 'Wajid Hussain (FinovaX Editorial Compliance Review)',
        contentParagraphs: ['Educational APR overview'],
        keyTakeaways: ['Confirm terms'],
        faqs: [],
      },
    ]);
    assert.equal(seoArticleConfig.robots, 'index, follow');
    assert.match(seoArticleConfig.ogImage, /^https?:\/\//);
    const graphNodes = (seoArticleConfig.jsonLd['@graph'] as Record<string, unknown>[]) || [];
    const articleNode = graphNodes.find((n) => n['@type'] === 'Article') as Record<string, unknown>;
    assert.ok(articleNode);
    assert.deepEqual(articleNode.reviewedBy, {
      '@type': 'Person',
      name: 'Wajid Hussain (FinovaX Editorial Compliance Review)',
    });
    assert.equal(articleNode.dateModified, freshDate);

    assert.equal(searchResults.some((r) => r.id === 'article-fresh-apr-guide'), true);
    assert.equal(searchResults.some((r) => r.id === 'article-expired-apr-guide'), false);
    pass('Router paths, default dark theme sync, 10-day freshness exclusion, YMYL JSON-LD & public search verified');

    // 2. Auth, Owner Password Reset & URL Sanitization Guards
    console.log('\n2. E2E Audit: Auth Guards, Owner Password Reset & URL Sanitization');
    const authService = await import('../src/services/authService.ts');
    const storageService = await import('../src/services/storageService.ts');

    const demoResetRes = await authService.sendOwnerPasswordReset('wajid12.iub@gmail.com');
    assert.equal(demoResetRes.ok, false);
    assert.match(demoResetRes.message, /Firebase Authentication/i);

    assert.equal(storageService.sanitizeExternalUrl('https://partner.example.com/offer?id=1'), 'https://partner.example.com/offer?id=1');
    assert.equal(storageService.sanitizeExternalUrl('javascript:alert(1)'), null);
    assert.equal(storageService.sanitizeExternalUrl('data:text/html,<script>'), null);
    assert.equal(storageService.sanitizeExternalUrl('http://insecure.example.com'), null);
    pass('Owner-scoped password reset guard & strict HTTPS external URL sanitization verified');

    // 3. Hop-by-Hop SSRF Redirect Protection
    console.log('\n3. E2E Audit: Outbound Feed & Web Summary Redirect SSRF Protection');
    const { fetchFeedFromSource, fetchPublicWebPageSummary, validateSafeExternalUrl } = await import(
      '../server/autopilot/feedMonitor.ts'
    );

    await assert.rejects(() => validateSafeExternalUrl('http://example.com/feed.xml'), /Only HTTPS/);
    await assert.rejects(() => validateSafeExternalUrl('https://127.0.0.1/feed.xml'), /private IP/);
    await assert.rejects(() => validateSafeExternalUrl('https://169.254.169.254/latest'), /private IP/);
    await assert.rejects(() => validateSafeExternalUrl('https://localhost/feed.xml'), /localhost/);

    const attemptedFetchUrls: string[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const target = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      attemptedFetchUrls.push(target);
      return new Response('', {
        status: 302,
        headers: { Location: 'https://127.0.0.1/internal-admin' },
      });
    }) as typeof fetch;

    try {
      await assert.rejects(
        () =>
          fetchFeedFromSource({
            id: 'redirect-test',
            name: 'Redirect Probe',
            organization: 'Test Org',
            url: 'https://93.184.216.34/feed.xml',
            type: 'rss',
            enabled: true,
            defaultCategory: 'Personal Loans',
            trustTier: 'reputable-us-media',
            respectRobotsTxt: false,
            lastCheckedAt: null,
            lastStatus: 'never',
            lastError: null,
            itemsDiscoveredCount: 0,
          }),
        /private IP/i
      );

      // Assert the redirected loopback URL was NEVER fetched
      assert.equal(
        attemptedFetchUrls.some((u) => u.includes('127.0.0.1')),
        false,
        'Redirect target 127.0.0.1 should be blocked before opening socket'
      );

      const summaryRes = await fetchPublicWebPageSummary('https://93.184.216.34/offer-page');
      assert.equal(summaryRes.fetchedOk, false);
      assert.match(summaryRes.note || '', /private IP/i);
      assert.equal(attemptedFetchUrls.some((u) => u.includes('127.0.0.1')), false);
    } finally {
      globalThis.fetch = originalFetch;
    }
    pass('Redirect SSRF blocked pre-connection for private/loopback redirect targets');

    // 4. Full Express Production Server E2E (Routes, 404, SEO Head, Sitemap, Contact API)
    console.log('\n4. E2E Audit: Live Express HTTP Server (Routes, SEO, Sitemap, Contact API)');
    const distIndex = path.join(REPO_ROOT, 'dist', 'index.html');
    assert.equal(fs.existsSync(distIndex), true, 'dist/index.html must exist before running HTTP E2E');

    const port = await getFreePort();
    const serverOrigin = `http://127.0.0.1:${port}`;
    const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: String(port),
        FINOVAX_AUTOPILOT_STORE_PATH: TEMP_STORE_PATH,
        FINOVAX_CONTACT_LOG_PATH: TEMP_CONTACT_PATH,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    try {
      await waitForServer(`${serverOrigin}/robots.txt`);

      const robotsRes = await fetch(`${serverOrigin}/robots.txt`);
      assert.equal(robotsRes.status, 200);
      const robotsText = await robotsRes.text();
      assert.match(robotsText, /Disallow: \/admin/);
      assert.match(robotsText, /Disallow: \/owner/);
      assert.match(robotsText, /Disallow: \/api\//);

      const sitemapRes = await fetch(`${serverOrigin}/sitemap.xml`);
      assert.equal(sitemapRes.status, 200);
      const sitemapXml = await sitemapRes.text();
      assert.match(sitemapXml, /<loc>https?:\/\/[^<]+\/credit-cards<\/loc>/);
      assert.match(sitemapXml, /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
      assert.doesNotMatch(sitemapXml, /apr-vs-interest-rate-us-loans/);

      // Public static fallback sitemap also purged retired baseline slugs
      const staticSitemap = fs.readFileSync(path.join(REPO_ROOT, 'public/sitemap.xml'), 'utf8');
      assert.doesNotMatch(staticSitemap, /apr-vs-interest-rate-us-loans/);

      const homeHtmlRes = await fetch(`${serverOrigin}/`);
      assert.equal(homeHtmlRes.status, 200);
      const homeHtml = await homeHtmlRes.text();
      assert.match(homeHtml, /<title>FinovaX/);
      assert.match(homeHtml, /<meta property="og:image" content="https?:\/\/[^"]+"/);
      assert.match(homeHtml, /<meta name="twitter:image" content="https?:\/\/[^"]+"/);

      const adminHtmlRes = await fetch(`${serverOrigin}/admin`);
      assert.equal(adminHtmlRes.status, 200);
      assert.equal(adminHtmlRes.headers.get('x-robots-tag'), 'noindex, nofollow');

      const notFoundRes = await fetch(`${serverOrigin}/non-existent-finovax-page`);
      assert.equal(notFoundRes.status, 404);
      assert.equal(notFoundRes.headers.get('x-robots-tag'), 'noindex, follow');

      const missingAssetRes = await fetch(`${serverOrigin}/assets/missing-file.js`);
      assert.equal(missingAssetRes.status, 404);

      const logoRes = await fetch(`${serverOrigin}/assets/finovax-logo.png`);
      assert.equal(logoRes.status, 200);
      assert.equal(logoRes.headers.get('content-type'), 'image/png');

      const heroImgRes = await fetch(`${serverOrigin}/assets/images/hero_us_fintech_1797005942471.jpg`);
      assert.equal(heroImgRes.status, 200);
      assert.match(heroImgRes.headers.get('content-type') || '', /^image\/jpeg/);

      // Contact form API: validation, honeypot rejection, successful submission, rate limiting
      const invalidContact = await fetch(`${serverOrigin}/api/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'A', email: 'bad', topic: 'Invalid', message: 'short' }),
      });
      assert.equal(invalidContact.status, 400);

      const honeypotContact = await fetch(`${serverOrigin}/api/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Bot User',
          email: 'bot@example.com',
          topic: 'Editorial Question',
          message: 'Automated spam probe message text',
          website: 'https://spam.example.com',
        }),
      });
      assert.equal(honeypotContact.status, 400);

      const validContact = await fetch(`${serverOrigin}/api/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Alex Morgan',
          email: 'alex.morgan@example.com',
          topic: 'Editorial Question',
          message: 'Hello FinovaX editorial desk, checking how Truth in Lending APR rules apply here.',
          website: '',
        }),
      });
      assert.equal(validContact.status, 201);
      const validContactJson = (await validContact.json()) as { ok: boolean; referenceId: string };
      assert.equal(validContactJson.ok, true);
      assert.match(validContactJson.referenceId, /^FX-[A-F0-9]{8}$/);
      assert.equal(fs.existsSync(TEMP_CONTACT_PATH), true);
      const loggedContact = fs.readFileSync(TEMP_CONTACT_PATH, 'utf8');
      assert.match(loggedContact, /Alex Morgan/);

      pass('Express SSR metadata, robots.txt, dynamic sitemap, 404 handling, logo asset & /api/contact verified cleanly');
    } finally {
      child.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 250));
      if (!child.killed) {
        child.kill('SIGKILL');
      }
    }

    // 5. Light Theme Contrast & Modal Accessibility Static Checks
    console.log('\n5. E2E Audit: Light Theme Contrast & Modal Accessibility');
    const cssSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/index.css'), 'utf8');
    const contactSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/pages/ContactPage.tsx'), 'utf8');
    const publishModalSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'src/components/dashboard/PublishConfirmModal.tsx'),
      'utf8'
    );
    const autopilotSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'src/components/dashboard/AIArticleAutopilotSection.tsx'),
      'utf8'
    );

    const headerSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/components/Header.tsx'), 'utf8');
    const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/App.tsx'), 'utf8');

    assert.doesNotMatch(contactSrc, /text-red-200/);
    assert.match(cssSrc, /bg-rose-950\\\/30/);
    assert.match(publishModalSrc, /e\.key === 'Escape'/);
    assert.match(autopilotSrc, /editError && \(/);
    assert.match(autopilotSrc, /aria-labelledby="edit-draft-modal-title"/);
    assert.match(autopilotSrc, /aria-label="Close edit draft modal"/);

    // Split Header.tsx into top header bar, mobile drawer, and desktop slide-out sidebar sections
    const mobileMarker = '{/* Mobile Navigation Drawer */}';
    const headerEndMarker = '</header>';
    const mobileIdx = headerSrc.indexOf(mobileMarker);
    const headerEndIdx = headerSrc.indexOf(headerEndMarker);
    assert.ok(mobileIdx > 0 && headerEndIdx > mobileIdx, 'Header.tsx must preserve mobile drawer and </header> boundaries');

    const topHeaderBarSrc = headerSrc.slice(0, mobileIdx);
    const mobileDrawerSrc = headerSrc.slice(mobileIdx, headerEndIdx);
    const desktopSidebarSrc = headerSrc.slice(headerEndIdx + headerEndMarker.length);

    // Main top header bar must remain free of Admin Login links, while including desktop menu toggle
    assert.doesNotMatch(topHeaderBarSrc, /Admin Login/i, 'Top desktop header bar must not display Admin Login');
    assert.doesNotMatch(topHeaderBarSrc, /getPathForPage\(['"](admin|owner)['"]\)/, 'Top header bar must not link directly to /admin or /owner');
    assert.match(topHeaderBarSrc, /aria-controls="desktop-quick-sidebar"/);
    assert.match(topHeaderBarSrc, /aria-expanded=\{desktopSidebarOpen\}/);
    assert.match(topHeaderBarSrc, /Financial Guides/);
    assert.match(topHeaderBarSrc, /About Us/);
    assert.match(topHeaderBarSrc, /Editorial Policy/);
    assert.match(topHeaderBarSrc, /Contact/);
    assert.match(topHeaderBarSrc, /Compare Products/);

    // Sidebar interaction & keyboard accessibility hooks
    assert.match(headerSrc, /event\.key === 'Escape'[\s\S]*?setDesktopSidebarOpen\(false\)/);
    assert.match(headerSrc, /desktopSidebarRef\.current &&[\s\S]*?!desktopSidebarRef\.current\.contains\(target\)[\s\S]*?setDesktopSidebarOpen\(false\)/);
    assert.match(headerSrc, /const handleLinkClick = \(page: PageSlug\) =>[\s\S]*?setDesktopSidebarOpen\(false\);[\s\S]*?onNavigate\(page\)/);

    // Desktop right slide-out sidebar (outside </header> so backdrop-blur doesn't clip fixed overlay)
    assert.match(desktopSidebarSrc, /id="desktop-quick-sidebar"/);
    assert.match(desktopSidebarSrc, /role="dialog"/);
    assert.match(desktopSidebarSrc, /aria-modal="true"/);
    assert.match(desktopSidebarSrc, /fixed right-0 top-0 bottom-0/);
    assert.match(desktopSidebarSrc, /aria-label="Close quick menu"/);
    assert.match(desktopSidebarSrc, /onClick=\{\(\) => setDesktopSidebarOpen\(false\)\}/);
    assert.match(desktopSidebarSrc, /<Lock\b/);
    assert.match(desktopSidebarSrc, /getPathForPage\('admin'\)/);
    assert.match(desktopSidebarSrc, /Admin Login/);

    // Mobile drawer places Admin Login near the bottom after primary links and Compare CTA
    const mobileCompareIdx = mobileDrawerSrc.indexOf('Compare Financial Products');
    const mobileAdminIdx = mobileDrawerSrc.indexOf("getPathForPage('admin')");
    assert.ok(mobileCompareIdx > 0 && mobileAdminIdx > mobileCompareIdx, 'Mobile drawer must place Admin Login near bottom after Compare CTA');
    assert.match(mobileDrawerSrc, /<Lock\b/);
    assert.match(mobileDrawerSrc, /Admin Login/);

    // Exactly two discreet Admin Login entries total (mobile drawer + desktop slide-out sidebar)
    const adminMatches = headerSrc.match(/Admin Login/g) || [];
    assert.equal(adminMatches.length, 2, 'Header.tsx must contain exactly 2 Admin Login entries (desktop sidebar + mobile drawer)');

    // Render Header in default closed state via React SSR to confirm public header hides Admin Login until opened
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { Header } = await import('../src/components/Header.tsx');
    const renderedHeader = renderToStaticMarkup(
      React.createElement(Header, {
        currentPage: 'home',
        onNavigate: () => {},
        onCompareClick: () => {},
        theme: 'dark',
        onToggleTheme: () => {},
        searchQuery: '',
        searchResults: [],
        onSearchQueryChange: () => {},
        onSearchSubmit: () => {},
        onSelectSearchResult: () => {},
        onClearSearch: () => {},
        verifiedOffers: [],
      })
    );
    assert.doesNotMatch(renderedHeader, /Admin Login/i, 'Closed public Header render must not expose Admin Login in main bar');
    assert.doesNotMatch(renderedHeader, /href="\/(admin|owner)"/i, 'Closed public Header render must not render /admin href in main bar');
    assert.match(renderedHeader, /aria-controls="desktop-quick-sidebar"/);
    assert.match(renderedHeader, /Financial Guides/);
    assert.match(renderedHeader, /Compare Products/);

    assert.match(appSrc, /if\s*\(isAdminPage\(currentPage\)\)\s*\{\s*if\s*\(!ownerSession\)\s*\{\s*return\s*\(\s*<OwnerLoginPage/);
    pass('Light-theme contrast tokens, modal ARIA hooks, discreet Admin Login sidebar/drawer, closed SSR render & /admin auth gate verified');

    // 6. Verify Production Files Untouched
    const prodStoreAfter = snapshotFile(PROD_STORE_PATH);
    const prodContactAfter = snapshotFile(PROD_CONTACT_PATH);
    const prodRulesAfter = snapshotFile(PROD_RULES_PATH);
    const draftRulesAfter = snapshotFile(DRAFT_RULES_PATH);

    assert.deepEqual(prodStoreAfter, prodStoreBefore, 'Production autopilot-store.json modified!');
    assert.deepEqual(prodContactAfter, prodContactBefore, 'Production contact-inquiries.jsonl modified!');
    assert.deepEqual(prodRulesAfter, prodRulesBefore, 'firestore.rules modified!');
    assert.deepEqual(draftRulesAfter, draftRulesBefore, 'DRAFT_firestore.rules modified!');

    console.log(`\nALL ${passed} END-TO-END AUDIT CHECKS PASSED (ZERO PRODUCTION DATA OR RULES MODIFIED).`);
  } finally {
    fs.rmSync(TEMP_DIR, { recursive: true, force: true });
  }
}

runE2EAudit().catch((err) => {
  console.error('\nE2E AUDIT FAILED:', err);
  process.exit(1);
});
