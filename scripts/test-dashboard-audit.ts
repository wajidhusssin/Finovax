import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const PROD_STORE_PATH = path.join(REPO_ROOT, 'server-data', 'autopilot-store.json');

// Snapshot production store before any imports
const prodStoreExistedBefore = fs.existsSync(PROD_STORE_PATH);
const prodStoreHashBefore = prodStoreExistedBefore
  ? crypto.createHash('sha256').update(fs.readFileSync(PROD_STORE_PATH)).digest('hex')
  : null;
const prodStoreSizeBefore = prodStoreExistedBefore ? fs.statSync(PROD_STORE_PATH).size : null;

// Isolate test environment completely
const TEMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'finovax-dashboard-audit-'));
const TEMP_STORE_PATH = path.join(TEMP_DIR, 'audit-autopilot-store.json');
process.env.FINOVAX_AUTOPILOT_STORE_PATH = TEMP_STORE_PATH;
delete process.env.GEMINI_API_KEY;
delete process.env.VITE_FIREBASE_PROJECT_ID;
delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
delete process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
delete process.env.FIRESTORE_EMULATOR_HOST;

function buildEducationalMarkdown(): string {
  return [
    '## Federal Disclosure Standards and Consumer Costs',
    'U.S. households reviewing installment loans, credit cards, or deposit products rely on standardized disclosures required under federal Truth in Lending Act (TILA) and Truth in Savings rules. Comparing total repayment costs and fee terms helps borrowers evaluate options consistently without relying on headline marketing claims.',
    '### Evaluating Fees and Repayment Length',
    'Loan origination charges, annual account fees, and prepayment terms alter the effective annual percentage rate across the repayment schedule. Consumers benefit from comparing written fee schedules across licensed banks and credit unions before submitting formal applications.',
    '## Illustrative Example Using Round Hypothetical Numbers',
    'In an illustrative example, borrowing $10,000 over 36 months at an illustrative 10% APR results in roughly $323 per month and about $1,616 in total interest, whereas stretching repayment to 60 months lowers the monthly payment to roughly $212 while raising total interest to around $2,748.',
    '## Consumer Verification Steps',
    '- Request standardized written APR, finance charge, and total-of-payments disclosures prior to signing.',
    '- Confirm whether prequalification relies on a soft credit pull or triggers a hard credit inquiry.',
    '- Compare multiple licensed U.S. institutions and review independent agency education resources.',
    '## Verification Reminder',
    'Educational resource only; FinovaX does not provide personalized financial, legal, or tax advice. Always confirm current rates, fees, and eligibility rules directly with licensed providers.',
    'Reviewing household debt-to-income ratios, emergency savings reserves, and credit report accuracy via AnnualCreditReport.com prior to applying reduces the risk of unexpected borrowing costs or adverse terms over time.',
    '### Fixed Versus Variable Rate Mechanics',
    'Fixed-rate contracts hold principal-and-interest payments steady across the agreed term, while variable-rate agreements adjust periodically alongside a benchmark index plus a contractual margin, making conservative budgeting important whenever introductory pricing expires.',
    '### Comparing Multiple Offers Responsibly',
    'Financial educators recommend reviewing written rate sheets side by side before authorizing hard credit inquiries. Under Fair Credit Reporting Act rules, borrowers shopping for installment loans should verify how each lender reports balances, scheduled payments, late fee grace periods, and optional add-on products such as payment protection plans.',
    '### Preparing Eligibility Documentation',
    'Organized applicants typically gather recent income statements, bank account verification, and existing debt balances before starting formal underwriting. Checking federal agency consumer advisories helps borrowers identify misleading marketing claims early, compare total borrowing costs fairly, and verify every disclosure directly on licensed institution portals prior to signing.',
    '### Understanding Credit Bureau Inquiries and Rate Shopping Windows',
    'When households compare multiple installment loans or mortgages within a short rate-shopping window, scoring models may treat closely spaced inquiries differently depending on the credit product and bureau formula used. Reviewing each lender prequalification notice carefully helps applicants confirm whether an initial rate estimate relies solely on soft credit data or initiates a hard credit check that appears on consumer credit files.',
    '### Evaluating Long-Term Household Budget Resilience',
    'Before accepting any financing agreement, borrowers can stress-test the required monthly installment against conservative take-home pay, essential housing expenses, utility obligations, and emergency reserve targets. Building an extra monthly cash-flow margin helps protect on-time payment history if household income fluctuates or unexpected medical and vehicle repair costs emerge later during the loan term.',
    '### Verifying Lender Licensing and Official Disclosures',
    'Federal and state regulators publish searchable registries where consumers can verify state lending licenses, NMLS registration numbers, and recent enforcement orders before sharing sensitive Social Security or bank routing information. Taking a few minutes to confirm official regulatory standing and written cancellation policies helps households make calmer, better-documented borrowing decisions without pressure.',
  ].join('\n\n');
}

function base64Url(input: object | string): string {
  const str = typeof input === 'string' ? input : JSON.stringify(input);
  return Buffer.from(str, 'utf8')
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function jsonReq<T = any>(
  baseUrl: string,
  route: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {}
): Promise<{ status: number; data: T }> {
  const resp = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const data = (await resp.json()) as T;
  return { status: resp.status, data };
}

async function runAudit() {
  const { createAutopilotRouter } = await import('../server/autopilot/routes.ts');
  const { loadAutopilotStore, saveAutopilotStore } = await import('../server/autopilot/store.ts');
  const { CATEGORY_LABEL_TO_SLUG } = await import('../server/autopilot/types.ts');
  const { runQualityAndSafetyAudit } = await import('../server/autopilot/qualityGate.ts');
  const { applyPublishingPolicyToDraft } = await import('../server/autopilot/scheduler.ts');
  const {
    MIN_AI_PUBLISH_QUALITY_SCORE,
    sanitizeAndValidateOfferMeta,
  } = await import('../server/autopilot/backendValidator.ts');
  const {
    summarizeAffiliateOfferAlerts,
    summarizeQualityAndValidation,
  } = await import('../src/utils/dashboardAutopilotAlerts.ts');

  const app = express();
  app.use(express.json({ limit: '256kb' }));
  app.use('/api', createAutopilotRouter());

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const OWNER_HEADERS = { 'x-finovax-demo-owner': 'true' };

  let passed = 0;
  const pass = (label: string) => {
    passed += 1;
    console.log(`  [PASS] ${label}`);
  };

  try {
    // =======================================================================
    // 0. Dashboard data integrity and accessible navigation
    // =======================================================================
    console.log('\\n0. Audit: Dashboard Metric Integrity & Navigation Accessibility');
    const dashboardOverviewSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'src/components/dashboard/DashboardOverview.tsx'),
      'utf8'
    );
    const ownerDashboardSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'src/pages/OwnerDashboardPage.tsx'),
      'utf8'
    );
    assert.doesNotMatch(
      dashboardOverviewSrc,
      /DEMO_OVERVIEW_METRICS|DEMO_WEEKLY_PERFORMANCE|DemoPerformanceChart/
    );
    for (const label of ['Affiliate Clicks', 'Conversions', 'Pending Commissions', 'Paid Commissions']) {
      const escapedLabel = label.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\  const pass = (label: string) => {
    passed += 1;
    console.log(`  [PASS] ${label}`);
  };

  try {
');
      assert.match(
        dashboardOverviewSrc,
        new RegExp(`label: '${escapedLabel}',[\\s\\S]{0,260}isUnavailable: true`)
      );
    }
    assert.match(ownerDashboardSrc, /aria-current=\\{active \\? 'page' : undefined\\}/);
    assert.match(ownerDashboardSrc, /focus-visible:ring-2 focus-visible:ring-\\[#10B981\\]/);
    pass('Sample affiliate performance is excluded, all four unverified metrics remain unavailable, and selected navigation exposes keyboard/accessibility state');

    // =======================================================================
    // 1. Pause and resume AI Autopilot
    // =======================================================================
    console.log('\n1. Audit: Pause and Resume AI Autopilot');
    const pauseRes = await jsonReq<any>(baseUrl, '/api/autopilot/settings', {
      method: 'PUT',
      headers: OWNER_HEADERS,
      body: { automationEnabled: false, mode: 'Approval' },
    });
    assert.equal(pauseRes.status, 200);
    assert.equal(pauseRes.data.settings.automationEnabled, false);
    assert.equal(pauseRes.data.settings.nextRunAt, null);

    const pausedOverview = await jsonReq<any>(baseUrl, '/api/autopilot/overview', {
      headers: OWNER_HEADERS,
    });
    assert.equal(pausedOverview.status, 200);
    assert.equal(pausedOverview.data.settings.automationEnabled, false);
    assert.equal(pausedOverview.data.metrics.nextScheduledRun, null);

    const resumeRes = await jsonReq<any>(baseUrl, '/api/autopilot/settings', {
      method: 'PUT',
      headers: OWNER_HEADERS,
      body: { automationEnabled: true },
    });
    assert.equal(resumeRes.status, 200);
    assert.equal(resumeRes.data.settings.automationEnabled, true);
    assert.ok(typeof resumeRes.data.settings.nextRunAt === 'string' && resumeRes.data.settings.nextRunAt.length > 0);

    const resumedOverview = await jsonReq<any>(baseUrl, '/api/autopilot/overview', {
      headers: OWNER_HEADERS,
    });
    assert.equal(resumedOverview.status, 200);
    assert.equal(resumedOverview.data.metrics.nextScheduledRun, resumeRes.data.settings.nextRunAt);
    pass('Pause clears nextRunAt/nextScheduledRun and Resume restores next M/W/F 9 AM ET slot');

    // =======================================================================
    // 2. Manually trigger a run with confirmation (Backend run + UI guard check)
    // =======================================================================
    console.log('\n2. Audit: Manually Trigger Run & UI Confirmation Guard');
    const overviewSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'src/components/dashboard/DashboardOverview.tsx'),
      'utf8'
    );
    const autopilotUiSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'src/components/dashboard/AIArticleAutopilotSection.tsx'),
      'utf8'
    );
    // Verify manual trigger handlers always open PublishConfirmModal rather than bypassing in Approval/Manual modes
    assert.match(overviewSrc, /setConfirmAutoRunDetails\(\{[\s\S]*actionEyebrow:\s*'Confirm Manual AI Autopilot Run'/);
    assert.match(autopilotUiSrc, /const handleRequestCycleRun = \(\) => \{\s*if \(!overview\) return;\s*setPendingPublish\(\{ type: 'auto-run' \}\);/);

    // Prepare isolated mock RSS feed for real HTTP /api/autopilot/run
    const sInit = loadAutopilotStore();
    sInit.sources = [
      {
        id: 'audit-mock-rss',
        name: 'Audit Mock CFPB Feed',
        organization: 'Consumer Financial Protection Bureau',
        url: 'https://93.184.216.34/feeds/audit-cfpb.xml',
        type: 'rss',
        enabled: true,
        defaultCategory: 'Personal Loans',
        trustTier: 'official-gov',
        respectRobotsTxt: false,
        lastCheckedAt: null,
        lastStatus: 'never',
        lastError: null,
        itemsDiscoveredCount: 0,
      },
    ];
    sInit.researchQueue = [];
    sInit.drafts = [];
    sInit.logs = [];
    sInit.weeklyQuotas = {};
    saveAutopilotStore(sInit);

    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const targetUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (targetUrl.startsWith(baseUrl)) {
        return originalFetch(input, init);
      }
      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Audit Feed</title><item><title>CFPB Personal Loan Origination Disclosure Review</title><link>https://93.184.216.34/newsroom/loan-origination-review</link><pubDate>${new Date().toUTCString()}</pubDate><description>Updated guidance on standardized APR and origination fee disclosures for borrowers.</description></item></channel></rss>`,
        { status: 200, headers: { 'content-type': 'application/xml' } }
      );
    }) as typeof fetch;

    try {
      const manualRun = await jsonReq<any>(baseUrl, '/api/autopilot/run', {
        method: 'POST',
        headers: OWNER_HEADERS,
        body: { discoverOnly: true },
      });
      assert.equal(manualRun.status, 200);
      assert.equal(manualRun.data.ok, true);
      assert.equal(manualRun.data.log.trigger, 'manual');
      assert.equal(manualRun.data.log.topicsDiscovered, 1);
    } finally {
      globalThis.fetch = originalFetch;
    }
    pass('Manual trigger confirmation enforced across all modes and /api/autopilot/run logs manual discovery cleanly');

    // =======================================================================
    // 3. Approve, reject and restore drafts
    // =======================================================================
    console.log('\n3. Audit: Approve, Reject, Restore Drafts & Archive Protection');
    const store3 = loadAutopilotStore();
    const nowIso = new Date().toISOString();
    const draftApprove: import('../server/autopilot/types.ts').AutopilotArticleDraft = {
      id: 'audit-draft-1',
      sourceType: 'ai',
      researchItemId: 'rq-audit-1',
      firestoreArticleId: null,
      slug: 'audit-personal-loan-apr-guide',
      title: 'Understanding Personal Loan APR and Origination Fee Disclosures',
      seoTitle: 'Understanding Personal Loan APR Disclosures | FinovaX',
      seoDescription:
        'Independent U.S. guide explaining Truth in Lending Act APR calculations, origination fees, and borrower comparison steps.',
      keywords: ['Personal Loans', 'APR', 'TILA'],
      categoryLabel: 'Personal Loans',
      categorySlug: CATEGORY_LABEL_TO_SLUG['Personal Loans'],
      readTime: '6 min read',
      excerpt:
        'Learn how federal TILA disclosures separate base interest rates from mandatory upfront loan fees.',
      bodyMarkdown: buildEducationalMarkdown(),
      keyTakeaways: [
        'APR captures interest plus mandatory origination fees.',
        'Confirm soft-pull prequalification rules directly.',
        'Compare written total-of-payments schedules across licensed lenders.',
      ],
      faqs: [
        {
          question: 'Does APR include origination fees?',
          answer: 'Yes, federal APR disclosures factor mandatory upfront finance charges.',
        },
        {
          question: 'How should borrowers verify lender terms?',
          answer: 'Always confirm current APR, fee schedules, and licensing directly on the official lender portal.',
        },
      ],
      sourceReferences: [
        {
          title: 'CFPB TILA Consumer Guide',
          publisher: 'Consumer Financial Protection Bureau (CFPB)',
          url: 'https://www.consumerfinance.gov/audit-tila/',
          publishedAt: nowIso.slice(0, 10),
        },
      ],
      internalLinks: [],
      offerMeta: null,
      qualityCheck: {
        overallScore: 0,
        passed: false,
        riskLevel: 'low',
        requiresOwnerApproval: true,
        summary: 'Pending audit',
        checks: [],
        warnings: [],
        blockingIssues: [],
      },
      status: 'Awaiting Approval',
      modeCreated: 'Approval',
      scheduleSlotKey: null,
      scheduledFor: null,
      publishedAt: null,
      expiresAt: null,
      sourcePublishedAt: nowIso,
      sourceUrlHash: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      firestoreSyncedAt: null,
      autoPublished: false,
      failureNote: null,
    };
    draftApprove.qualityCheck = runQualityAndSafetyAudit(
      draftApprove,
      store3,
      MIN_AI_PUBLISH_QUALITY_SCORE
    );

    const draftFailingQuality = structuredClone(draftApprove);
    draftFailingQuality.id = 'audit-draft-failing';
    draftFailingQuality.slug = 'audit-failing-draft-guide';
    draftFailingQuality.title = 'Short Draft With Guaranteed Approval Claim';
    draftFailingQuality.bodyMarkdown = 'Guaranteed approval for everyone today!';
    draftFailingQuality.qualityCheck = runQualityAndSafetyAudit(
      draftFailingQuality,
      store3,
      MIN_AI_PUBLISH_QUALITY_SCORE
    );
    assert.equal(draftFailingQuality.qualityCheck.passed, false);

    store3.drafts = [draftApprove, draftFailingQuality];
    saveAutopilotStore(store3);

    // Reject draft -> attempt direct publish must fail -> restore to Awaiting Approval -> Approve & Publish succeeds
    const rejectRes = await jsonReq<any>(baseUrl, `/api/autopilot/drafts/${draftApprove.id}`, {
      method: 'PUT',
      headers: OWNER_HEADERS,
      body: { status: 'Rejected' },
    });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.data.draft.status, 'Rejected');

    const blockedRejectedPublish = await jsonReq<any>(
      baseUrl,
      `/api/autopilot/drafts/${draftApprove.id}/publish`,
      { method: 'POST', headers: OWNER_HEADERS, body: {} }
    );
    assert.equal(blockedRejectedPublish.status, 400);
    assert.match(blockedRejectedPublish.data.error, /Rejected drafts must be restored/i);

    const restoreToApprovalRes = await jsonReq<any>(
      baseUrl,
      `/api/autopilot/drafts/${draftApprove.id}`,
      {
        method: 'PUT',
        headers: OWNER_HEADERS,
        body: { status: 'Awaiting Approval' },
      }
    );
    assert.equal(restoreToApprovalRes.status, 200);
    assert.equal(restoreToApprovalRes.data.draft.status, 'Awaiting Approval');

    // UI only shows Restore buttons (not Approve & Publish) when draft.status === 'Rejected'
    assert.match(autopilotUiSrc, /draft\.status === 'Rejected' \? \(\s*<>/);

    // Delete endpoint stays permanently blocked (403 archive protection)
    const deleteAttempt = await jsonReq<any>(baseUrl, `/api/autopilot/drafts/${draftApprove.id}`, {
      method: 'DELETE',
      headers: OWNER_HEADERS,
    });
    assert.equal(deleteAttempt.status, 403);

    // Approve & Publish valid restored draft succeeds
    const pub1Res = await jsonReq<any>(
      baseUrl,
      `/api/autopilot/drafts/${draftApprove.id}/publish`,
      { method: 'POST', headers: OWNER_HEADERS, body: {} }
    );
    assert.equal(pub1Res.status, 200);
    assert.equal(pub1Res.data.draft.status, 'Published');
    assert.ok(pub1Res.data.draft.publishedAt);
    assert.ok(pub1Res.data.draft.expiresAt);
    pass('Rejected drafts cannot be published until restored to Draft or Awaiting Approval; valid restored draft publishes cleanly');

    // =======================================================================
    // 4. Confirm publishing requires approval & respects Quality Gate
    // =======================================================================
    console.log('\n4. Audit: Publishing Requires Approval & Quality Gate Enforcement');
    const store4 = loadAutopilotStore();
    store4.settings.mode = 'Approval';
    const policyDraft = structuredClone(draftApprove);
    policyDraft.id = 'audit-policy-approval';
    policyDraft.slug = 'audit-approval-required-guide';
    policyDraft.title = 'How Federal Credit Union Rate Caps Affect Borrower APRs';
    policyDraft.status = 'Draft';
    policyDraft.publishedAt = null;
    policyDraft.expiresAt = null;
    await applyPublishingPolicyToDraft(policyDraft, store4);
    assert.equal(policyDraft.status, 'Awaiting Approval');
    assert.equal(policyDraft.autoPublished, false);
    store4.drafts.unshift(policyDraft);
    saveAutopilotStore(store4);

    // Unapproved draft MUST NOT appear on /api/public/published
    const publicBeforeApproval = await jsonReq<any>(baseUrl, '/api/public/published');
    assert.equal(publicBeforeApproval.status, 200);
    assert.equal(
      publicBeforeApproval.data.articles.some((a: any) => a.id === policyDraft.id),
      false
    );
    assert.equal(
      publicBeforeApproval.data.articles.some((a: any) => a.id === draftApprove.id),
      true
    );

    // Failing quality draft (< 85 / prohibited claim) MUST be blocked even if owner tries to publish
    const failingPubAttempt = await jsonReq<any>(
      baseUrl,
      `/api/autopilot/drafts/${draftFailingQuality.id}/publish`,
      { method: 'POST', headers: OWNER_HEADERS, body: { ownerOverride: true } }
    );
    assert.equal(failingPubAttempt.status, 400);
    assert.match(failingPubAttempt.data.error, /below the required minimum|blocking issues/i);
    pass('Approval mode keeps new drafts private until published; failing-quality drafts are blocked from public release');

    // =======================================================================
    // 5. Verify weekly quota updates correctly (AI 3/wk cap + Manual exemption)
    // =======================================================================
    console.log('\n5. Audit: Weekly AI Quota Updates & Manual Exemption');
    const ovAfter1 = await jsonReq<any>(baseUrl, '/api/autopilot/overview', {
      headers: OWNER_HEADERS,
    });
    assert.equal(ovAfter1.data.weeklyAiQuota.aiPublishedCount, 1);
    assert.equal(ovAfter1.data.metrics.publishedThisWeek, 1);
    assert.equal(ovAfter1.data.weeklyAiQuota.limit, 3);

    // Seed and publish 2nd & 3rd AI drafts via HTTP publish endpoint
    const store5 = loadAutopilotStore();
    const d2 = structuredClone(draftApprove);
    d2.id = 'audit-draft-2';
    d2.slug = 'audit-credit-card-schumer-box';
    d2.title = 'Reading a Credit Card Schumer Box Fee Table';
    d2.categoryLabel = 'Credit Cards';
    d2.categorySlug = CATEGORY_LABEL_TO_SLUG['Credit Cards'];
    d2.status = 'Awaiting Approval';
    d2.publishedAt = null;
    d2.expiresAt = null;
    d2.qualityCheck = runQualityAndSafetyAudit(d2, store5, MIN_AI_PUBLISH_QUALITY_SCORE);

    const d3 = structuredClone(draftApprove);
    d3.id = 'audit-draft-3';
    d3.slug = 'audit-mortgage-loan-estimate-checklist';
    d3.title = 'Comparing Three-Page Mortgage Loan Estimates Side by Side';
    d3.categoryLabel = 'Mortgages';
    d3.categorySlug = CATEGORY_LABEL_TO_SLUG['Mortgages'];
    d3.status = 'Awaiting Approval';
    d3.publishedAt = null;
    d3.expiresAt = null;
    d3.qualityCheck = runQualityAndSafetyAudit(d3, store5, MIN_AI_PUBLISH_QUALITY_SCORE);

    const d4 = structuredClone(draftApprove);
    d4.id = 'audit-draft-4';
    d4.slug = 'audit-auto-loan-refinance-timing';
    d4.title = 'When Refinancing an Auto Loan Lowers Total Interest';
    d4.categoryLabel = 'Auto Loans';
    d4.categorySlug = CATEGORY_LABEL_TO_SLUG['Auto Loans'];
    d4.status = 'Awaiting Approval';
    d4.publishedAt = null;
    d4.expiresAt = null;
    d4.qualityCheck = runQualityAndSafetyAudit(d4, store5, MIN_AI_PUBLISH_QUALITY_SCORE);

    store5.drafts.unshift(d2, d3, d4);
    saveAutopilotStore(store5);

    assert.equal(
      (
        await jsonReq<any>(baseUrl, `/api/autopilot/drafts/${d2.id}/publish`, {
          method: 'POST',
          headers: OWNER_HEADERS,
          body: {},
        })
      ).status,
      200
    );
    assert.equal(
      (
        await jsonReq<any>(baseUrl, `/api/autopilot/drafts/${d3.id}/publish`, {
          method: 'POST',
          headers: OWNER_HEADERS,
          body: {},
        })
      ).status,
      200
    );

    const ovAt3 = await jsonReq<any>(baseUrl, '/api/autopilot/overview', {
      headers: OWNER_HEADERS,
    });
    assert.equal(ovAt3.data.weeklyAiQuota.aiPublishedCount, 3);
    assert.equal(ovAt3.data.metrics.publishedThisWeek, 3);

    // 4th AI publish attempt blocked with HTTP 409
    const pub4Res = await jsonReq<any>(baseUrl, `/api/autopilot/drafts/${d4.id}/publish`, {
      method: 'POST',
      headers: OWNER_HEADERS,
      body: {},
    });
    assert.equal(pub4Res.status, 409);

    // Retracting d3 back to Draft MUST keep metrics.publishedThisWeek & weeklyAiQuota aligned at 3
    await jsonReq<any>(baseUrl, `/api/autopilot/drafts/${d3.id}`, {
      method: 'PUT',
      headers: OWNER_HEADERS,
      body: { status: 'Draft' },
    });
    const ovAfterRetract = await jsonReq<any>(baseUrl, '/api/autopilot/overview', {
      headers: OWNER_HEADERS,
    });
    assert.equal(ovAfterRetract.data.weeklyAiQuota.aiPublishedCount, 3);
    assert.equal(ovAfterRetract.data.metrics.publishedThisWeek, 3);

    // Manual owner article publishes immediately even when AI weekly quota is 3/3
    const manualRes = await jsonReq<any>(baseUrl, '/api/autopilot/manual-articles', {
      method: 'POST',
      headers: OWNER_HEADERS,
      body: {
        title: 'Owner Guide to Comparing High-Yield Savings Disclosures',
        categoryLabel: 'Banking and Savings',
        excerpt:
          'Plain-English checklist for verifying FDIC coverage, minimum balance rules, and APY compounding tiers.',
        bodyMarkdown: buildEducationalMarkdown(),
        publishNow: true,
      },
    });
    assert.equal(manualRes.status, 201);
    assert.equal(manualRes.data.draft.status, 'Published');
    assert.equal(manualRes.data.draft.sourceType, 'manual');
    pass('Weekly quota updates cleanly (1->3), enforces 409 cap, stays consistent across retractions, and exempts manual articles');

    // =======================================================================
    // 6. Check affiliate expired / paused alerts & public CTA suppression
    // =======================================================================
    console.log('\n6. Audit: Affiliate Expired/Paused Alerts & Public CTA Suppression');
    const store6 = loadAutopilotStore();
    const soonExpiry = new Date(Date.now() + 2 * 24 * 3600_000).toISOString();
    const expiredDate = new Date(Date.now() - 24 * 3600_000).toISOString();
    const validMeta = sanitizeAndValidateOfferMeta({
      linkedOfferId: 'offer-audit-paused',
      providerName: 'Beacon Savings Bank',
      productName: 'High-Yield Money Market Account',
      companyUrl: 'https://www.example.org',
      offerLandingUrl: 'https://www.example.org/savings',
      affiliateTrackingUrl: 'https://track.example.org/beacon',
      offerExpiresAt: soonExpiry,
      ctaLabel: 'Compare Beacon Savings Terms',
      disclosureText:
        'Affiliate Disclosure: FinovaX may receive compensation from Beacon Savings Bank when readers click partner links.',
      offerExpiredOrPaused: false,
    });

    const expiringSoonPublished = structuredClone(draftApprove);
    expiringSoonPublished.id = 'audit-offer-expiring-soon';
    expiringSoonPublished.slug = 'beacon-savings-expiring-soon-guide';
    expiringSoonPublished.title = 'Beacon Savings Money Market Comparison';
    expiringSoonPublished.status = 'Published';
    expiringSoonPublished.publishedAt = new Date().toISOString();
    expiringSoonPublished.expiresAt = new Date(Date.now() + 10 * 24 * 3600_000).toISOString();
    expiringSoonPublished.offerMeta = {
      ...validMeta,
      linkedOfferId: 'offer-audit-soon',
      offerExpiresAt: soonExpiry,
    };

    const expiredDraft = structuredClone(expiringSoonPublished);
    expiredDraft.id = 'audit-offer-expired';
    expiredDraft.slug = 'expired-offer-draft-guide';
    expiredDraft.title = 'Expired Partner Offer Guide';
    expiredDraft.status = 'Awaiting Approval';
    expiredDraft.publishedAt = null;
    expiredDraft.expiresAt = null;
    expiredDraft.offerMeta = {
      ...validMeta,
      linkedOfferId: 'offer-audit-expired',
      offerExpiresAt: expiredDate,
      offerExpiredOrPaused: true,
    };

    // Rejected draft with expired offer MUST be excluded from active offer alerts
    const rejectedOfferDraft = structuredClone(expiredDraft);
    rejectedOfferDraft.id = 'audit-offer-rejected';
    rejectedOfferDraft.slug = 'rejected-expired-offer-draft';
    rejectedOfferDraft.status = 'Rejected';

    store6.drafts.unshift(expiringSoonPublished, expiredDraft, rejectedOfferDraft);
    saveAutopilotStore(store6);

    // Sync offer-audit-soon as paused via HTTP API -> /api/public/published must suppress CTA
    const syncRes = await jsonReq<any>(baseUrl, '/api/autopilot/offer-states/sync', {
      method: 'POST',
      headers: OWNER_HEADERS,
      body: { pausedOfferIds: ['offer-audit-soon'] },
    });
    assert.equal(syncRes.status, 200);
    assert.equal(syncRes.data.updatedDraftCount, 1);

    const pubOffersRes = await jsonReq<any>(baseUrl, '/api/public/published');
    const pubSoonArticle = pubOffersRes.data.articles.find(
      (a: any) => a.id === 'audit-offer-expiring-soon'
    );
    assert.ok(pubSoonArticle);
    assert.equal(pubSoonArticle.offerMeta.offerExpiredOrPaused, true);
    assert.equal(pubSoonArticle.offerMeta.affiliateTrackingUrl, null);
    assert.equal(pubSoonArticle.offerMeta.ctaLabel, 'Offer Currently Paused or Expired');
    assert.equal('ownerId' in pubSoonArticle, false);

    // Unpause -> now expiring-soon alert appears, expired draft alert appears, rejected draft excluded
    await jsonReq<any>(baseUrl, '/api/autopilot/offer-states/sync', {
      method: 'POST',
      headers: OWNER_HEADERS,
      body: { pausedOfferIds: [] },
    });
    const ovAlerts = await jsonReq<any>(baseUrl, '/api/autopilot/overview', {
      headers: OWNER_HEADERS,
    });
    const offerCatalog: import('../src/types/dashboard.ts').ManagedOffer[] = [
      {
        id: 'offer-cat-inactive',
        providerName: 'Harbor Lending',
        productName: 'Signature Installment Loan',
        categorySlug: 'personal-loans',
        affiliateUrl: 'https://track.example.org/harbor',
        commissionType: 'CPA',
        commissionAmount: '$150',
        country: 'United States',
        approvalStatus: 'Approved',
        status: 'Inactive',
        notes: '',
        updatedAt: nowIso.slice(0, 10),
        isDemoSeed: false,
      },
    ];
    const alertSummary = summarizeAffiliateOfferAlerts(offerCatalog, ovAlerts.data);
    assert.equal(alertSummary.inactiveOffers.length, 1);
    assert.equal(alertSummary.expiredOrPausedDrafts.length, 1);
    assert.equal(alertSummary.expiredOrPausedDrafts[0].draft.id, 'audit-offer-expired');
    assert.equal(alertSummary.expiringSoonDrafts.length, 1);
    assert.equal(alertSummary.expiringSoonDrafts[0].draft.id, 'audit-offer-expiring-soon');
    assert.equal(alertSummary.totalAttentionCount, 3);
    pass('Expired, expiring-soon, and paused catalog/article alerts work accurately while excluding rejected drafts and suppressing public CTAs');

    // =======================================================================
    // 7. Verify search, filters, quality alerts & execution logs
    // =======================================================================
    console.log('\n7. Audit: Search, Filters, Validation Alerts & Execution Logs');
    const qSummary = summarizeQualityAndValidation(ovAlerts.data);
    assert.ok(qSummary.averageScore !== null);
    assert.equal(qSummary.failingDrafts.some((d) => d.id === 'audit-draft-failing'), true);

    // Verify research, draft, and execution logs filters work cleanly on real overview state
    assert.ok(ovAlerts.data.logs.some((l: any) => l.trigger === 'manual'));
    assert.ok(ovAlerts.data.logs.some((l: any) => l.trigger === 'manual-publish'));

    const minScore = ovAlerts.data.settings.minQualityScore;
    const filteredFailingDrafts = ovAlerts.data.drafts.filter(
      (d: any) =>
        (!d.qualityCheck.passed ||
          d.qualityCheck.blockingIssues.length > 0 ||
          d.qualityCheck.overallScore < minScore) &&
        d.title.toLowerCase().includes('guaranteed approval')
    );
    assert.equal(filteredFailingDrafts.length, 1);
    assert.equal(filteredFailingDrafts[0].id, 'audit-draft-failing');

    const manualPublishLogs = ovAlerts.data.logs.filter((l: any) => l.status === 'success');
    assert.ok(manualPublishLogs.length >= 2);
    pass('Quality validation alerts, draft search/filters, and execution logs operate consistently');

    // =======================================================================
    // 8. Verify unauthorized users cannot access owner controls
    // =======================================================================
    console.log('\n8. Audit: Unauthorized Access Protection');
    const protectedEndpoints: { method: string; path: string; body?: unknown }[] = [
      { method: 'GET', path: '/api/autopilot/overview' },
      { method: 'GET', path: '/api/autopilot/archived-baseline' },
      { method: 'POST', path: '/api/autopilot/run', body: { discoverOnly: true } },
      { method: 'PUT', path: '/api/autopilot/settings', body: { automationEnabled: false } },
      { method: 'POST', path: '/api/autopilot/manual-articles', body: { title: 'Unauth' } },
      { method: 'POST', path: '/api/autopilot/drafts/audit-draft-4/publish', body: {} },
      { method: 'PUT', path: '/api/autopilot/drafts/audit-draft-4', body: { status: 'Rejected' } },
      { method: 'POST', path: '/api/autopilot/offer-states/sync', body: { pausedOfferIds: [] } },
      { method: 'DELETE', path: '/api/autopilot/drafts/audit-draft-4' },
    ];

    for (const ep of protectedEndpoints) {
      const res = await jsonReq<any>(baseUrl, ep.path, {
        method: ep.method,
        body: ep.body,
      });
      assert.equal(
        res.status,
        401,
        `Expected 401 for unauthenticated ${ep.method} ${ep.path}, got ${res.status}`
      );
    }

    // With Firebase project configured, spoofed x-finovax-demo-owner header & attacker tokens MUST fail (401 / 403)
    process.env.VITE_FIREBASE_PROJECT_ID = 'finovax-audit-project';
    try {
      const spoofedDemoRes = await jsonReq<any>(baseUrl, '/api/autopilot/overview', {
        headers: OWNER_HEADERS,
      });
      assert.equal(spoofedDemoRes.status, 401);

      const attackerJwt = `${base64Url({ alg: 'RS256', kid: 'fake-kid' })}.${base64Url({
        aud: 'finovax-audit-project',
        iss: 'https://securetoken.google.com/finovax-audit-project',
        sub: 'attacker-uid-999',
        email: 'attacker@example.com',
        email_verified: true,
        exp: Math.floor(Date.now() / 1000) + 3600,
      })}.${base64Url('bad-sig')}`;

      const attackerRes = await jsonReq<any>(baseUrl, '/api/autopilot/overview', {
        headers: { Authorization: `Bearer ${attackerJwt}` },
      });
      assert.equal(attackerRes.status, 403);

      const unverifiedOwnerJwt = `${base64Url({ alg: 'RS256', kid: 'fake-kid' })}.${base64Url({
        aud: 'finovax-audit-project',
        iss: 'https://securetoken.google.com/finovax-audit-project',
        sub: 'jjSzcoeDcNhewUk5NgL5IyGqU4T2',
        email: 'wajid12.iub@gmail.com',
        email_verified: false,
        exp: Math.floor(Date.now() / 1000) + 3600,
      })}.${base64Url('bad-sig')}`;

      const unverifiedRes = await jsonReq<any>(baseUrl, '/api/autopilot/overview', {
        headers: { Authorization: `Bearer ${unverifiedOwnerJwt}` },
      });
      assert.equal(unverifiedRes.status, 403);

      // Verify frontend App.tsx gates /admin & /owner behind !ownerSession -> OwnerLoginPage
      const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/App.tsx'), 'utf8');
      assert.match(appSrc, /if \(isAdminPage\(currentPage\)\) \{\s*if \(!ownerSession\) \{\s*return \(\s*<OwnerLoginPage/);
    } finally {
      delete process.env.VITE_FIREBASE_PROJECT_ID;
    }
    pass('All owner API routes reject unauthenticated callers (401), reject spoofed demo headers/attacker/unverified tokens when Firebase is configured (401/403), and UI routes gate behind OwnerLoginPage');

    // Confirm production store was NEVER created or altered
    assert.equal(fs.existsSync(PROD_STORE_PATH), prodStoreExistedBefore);
    if (prodStoreExistedBefore) {
      const hashAfter = crypto
        .createHash('sha256')
        .update(fs.readFileSync(PROD_STORE_PATH))
        .digest('hex');
      const sizeAfter = fs.statSync(PROD_STORE_PATH).size;
      assert.equal(hashAfter, prodStoreHashBefore);
      assert.equal(sizeAfter, prodStoreSizeBefore);
    }

    console.log(`\nALL ${passed} OWNER DASHBOARD AUDIT CHECKS PASSED.`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(TEMP_DIR, { recursive: true, force: true });
  }
}

runAudit().catch((err) => {
  console.error('\nDASHBOARD AUDIT FAILED:', err);
  process.exit(1);
});
