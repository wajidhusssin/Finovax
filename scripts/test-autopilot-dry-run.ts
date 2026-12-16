import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Isolate completely from production store, live Gemini API, and production Firebase BEFORE importing autopilot modules
const TEMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'finovax-autopilot-dryrun-'));
const TEMP_STORE_PATH = path.join(TEMP_DIR, 'autopilot-store.json');
process.env.FINOVAX_AUTOPILOT_STORE_PATH = TEMP_STORE_PATH;
delete process.env.GEMINI_API_KEY;
delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
delete process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
delete process.env.FIRESTORE_EMULATOR_HOST;

function buildValidMarkdown(extraNote = ''): string {
  const paragraphs = [
    '## Understanding U.S. Consumer Borrowing Mechanics',
    'According to recent updates from the Consumer Financial Protection Bureau (CFPB) dated this week, U.S. households comparing credit and installment products benefit from reviewing total repayment costs rather than headline monthly payment figures alone. Federal Truth in Lending Act (TILA) disclosures require lenders to present standardized annual percentage rates (APRs) and finance charges so borrowers can compare offers consistently.',
    '### Cost Drivers and Fee Structures',
    'When evaluating a consumer loan or credit line, borrowers should inspect origination charges, late payment terms, and prepayment rules. Even modest differences in fee structures change the effective APR over a multi-year repayment schedule.',
    '## Illustrative Example of Repayment Trade-Offs',
    'In an illustrative example using round hypothetical numbers, suppose a household borrows $10,000 over 36 months at an illustrative 10% APR versus 60 months at the same rate. Stretching the term lowers the monthly obligation from roughly $323 to $212, while increasing total interest paid from about $1,616 to $2,748 over the full schedule.',
    '## Consumer Verification Checklist',
    '- Request a written TILA disclosure showing APR, finance charge, and total of payments before signing.',
    '- Confirm whether rate inquiries use a soft credit pull for prequalification or a hard inquiry at formal application.',
    '- Check for origination fees, annual maintenance charges, or autopay requirements.',
    '- Compare at least two licensed U.S. banks, credit unions, or regulated online institutions.',
    '## Official Verification Reminder',
    'Educational resource only; FinovaX does not provide personalized financial, legal, or tax advice. Always confirm current rates, fees, and eligibility terms directly with a licensed lender or official agency guidance.',
    'Households planning major financing decisions should also review their debt-to-income ratio, emergency savings buffer, and credit report accuracy through AnnualCreditReport.com prior to submitting formal applications. Official agency notices help consumers spot deceptive fee practices early and verify statutory protections available under federal and state law.',
    '### Comparing Multiple Offers Responsibly',
    'Financial educators emphasize reviewing standardized rate sheets side by side before authorizing hard credit inquiries. Under federal Fair Credit Reporting Act guidelines, borrowers shopping for installment credit within a focused window should still track how each creditor reports balances, minimum monthly payments, and optional add-on products such as credit insurance or debt cancellation coverage.',
    '### Understanding Variable Versus Fixed Terms',
    'Fixed-rate agreements lock the scheduled principal-and-interest payment for the duration of the contract, whereas variable-rate lines fluctuate with a published benchmark index plus a contractual margin. Confirming whether a promotional rate resets after an introductory period helps households budget conservatively across changing economic conditions and avoid unexpected payment shock later in the term.',
    extraNote,
  ];
  return paragraphs.filter(Boolean).join('\n\n');
}

async function runDryRunTests() {
  const {
    VALID_FINANCIAL_CATEGORIES,
    CATEGORY_LABEL_TO_SLUG,
  } = await import('../server/autopilot/types.ts');
  const {
    computeCategoryCoverageStats,
    computeExpiresAtIso,
    getIsoWeekKeyEt,
    getNextScheduledSlotEt,
    getScheduledSlotKeyEt,
    isWithinScheduledCatchUpWindowEt,
    selectNextTargetCategory,
  } = await import('../server/autopilot/freshness.ts');
  const {
    buildAndValidatePublicArticleRecord,
    countAiPublishedInIsoWeek,
    isOfferExpiredOrPausedNow,
    MAX_AI_WEEKLY_QUOTA,
    MIN_AI_PUBLISH_QUALITY_SCORE,
    sanitizeAndValidateOfferMeta,
    validateContentArticleForWrite,
  } = await import('../server/autopilot/backendValidator.ts');
  const {
    findClosestDuplicate,
    runQualityAndSafetyAudit,
  } = await import('../server/autopilot/qualityGate.ts');
  const { loadAutopilotStore, saveAutopilotStore } = await import('../server/autopilot/store.ts');
  const {
    applyPublishingPolicyToDraft,
    createManualArticle,
    isSchedulerRunning,
    publishAutopilotDraft,
    runAutopilotCycle,
    syncOfferStatesWithStore,
  } = await import('../server/autopilot/scheduler.ts');

  type DraftType = import('../server/autopilot/types.ts').AutopilotArticleDraft;
  type StoreType = import('../server/autopilot/types.ts').AutopilotStoreState;

  const makeMockAiDraft = (
    store: StoreType,
    overrides: Partial<DraftType> & { id: string; slug: string; title: string }
  ): DraftType => {
    const nowIso = new Date().toISOString();
    const { id, slug, title, ...restOverrides } = overrides;
    const categoryLabel = restOverrides.categoryLabel ?? 'Personal Loans';
    const base: DraftType = {
      id,
      sourceType: 'ai',
      researchItemId: `rq-${id}`,
      firestoreArticleId: null,
      slug,
      title,
      seoTitle: `${title} | FinovaX`,
      seoDescription:
        'Independent U.S. consumer guide explaining federal disclosure rules, borrowing costs, illustrative repayment math, and verification steps.',
      keywords: [categoryLabel, 'CFPB', 'TILA', 'Consumer Finance'],
      categoryLabel,
      categorySlug: CATEGORY_LABEL_TO_SLUG[categoryLabel],
      readTime: '6 min read',
      excerpt:
        'An educational U.S. consumer guide explaining disclosure rules, cost factors, and practical verification steps before applying.',
      bodyMarkdown: buildValidMarkdown(),
      keyTakeaways: [
        'Compare total repayment cost and APR rather than monthly payment alone.',
        'Inspect origination and servicing fees before accepting loan terms.',
        'Verify credit inquiry type and statutory disclosures directly with providers.',
      ],
      faqs: [
        {
          question: 'Why does APR differ from the base interest rate?',
          answer:
            'APR reflects both the interest rate and certain mandatory upfront charges such as origination fees expressed as an annualized rate.',
        },
        {
          question: 'How can consumers verify lender disclosures?',
          answer:
            'Review the written Truth in Lending Act disclosure on the official provider portal before signing any credit agreement.',
        },
      ],
      sourceReferences: [
        {
          title: `CFPB Consumer Guidance ${id}`,
          publisher: 'Consumer Financial Protection Bureau (CFPB)',
          url: `https://www.consumerfinance.gov/about-us/newsroom/mock-${id}/`,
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
      modeCreated: 'Controlled Auto-Publish',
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
      ...restOverrides,
    };

    base.qualityCheck =
      overrides.qualityCheck ??
      runQualityAndSafetyAudit(base, store, MIN_AI_PUBLISH_QUALITY_SCORE);
    return base;
  };

  let passedChecks = 0;
  const recordPass = (label: string) => {
    passedChecks += 1;
    console.log(`  [PASS] ${label}`);
  };

  try {
    // ------------------------------------------------------------------
    // 1. Automatic Topic Rotation across all 8 financial categories
    // ------------------------------------------------------------------
    console.log('\n1. Testing Automatic Topic Rotation (8 Categories)');
    const rotationStore = loadAutopilotStore();
    rotationStore.drafts = [];
    const nowMs = Date.now();
    const visited: string[] = [];

    for (let i = 0; i < VALID_FINANCIAL_CATEGORIES.length; i++) {
      const cat = selectNextTargetCategory(rotationStore.drafts, i, nowMs);
      visited.push(cat);
      const mockPub = makeMockAiDraft(rotationStore, {
        id: `rot-${i}`,
        slug: `rot-guide-${i}`,
        title: `Unique Consumer Finance Topic Number ${i} Covering ${cat}`,
        categoryLabel: cat,
        status: 'Published',
        publishedAt: new Date(nowMs - (8 - i) * 3600_000).toISOString(),
        expiresAt: computeExpiresAtIso(new Date(nowMs - (8 - i) * 3600_000).toISOString()),
      });
      rotationStore.drafts.push(mockPub);
    }

    assert.equal(
      new Set(visited).size,
      VALID_FINANCIAL_CATEGORIES.length,
      `Expected all 8 categories visited, got: ${visited.join(', ')}`
    );
    recordPass('Rotates cleanly through all 8 FinovaX financial categories without repeats');

    // Expire one category (>10 days old) and ensure rotator prioritizes the 0-fresh-article category
    const expiredPubIso = new Date(nowMs - 12 * 24 * 60 * 60 * 1000).toISOString();
    rotationStore.drafts[0].publishedAt = expiredPubIso;
    rotationStore.drafts[0].expiresAt = computeExpiresAtIso(expiredPubIso);
    const prioritizedAfterExpiry = selectNextTargetCategory(rotationStore.drafts, 3, nowMs);
    assert.equal(prioritizedAfterExpiry, visited[0]);
    const stats = computeCategoryCoverageStats(rotationStore.drafts, nowMs);
    assert.equal(stats.find((s) => s.categoryLabel === visited[0])?.freshPublicCount, 0);
    recordPass('Prioritizes categories with 0 fresh (<=10-day) public articles over populated ones');

    // ------------------------------------------------------------------
    // 2. Three-Articles-Per-Week Publishing Quota & Mon/Wed/Fri ET Schedule
    // ------------------------------------------------------------------
    console.log('\n2. Testing 3-Articles-Per-Week Publishing Quota & Schedule');
    assert.equal(MAX_AI_WEEKLY_QUOTA, 3);

    // Check Mon/Wed/Fri 9:00 AM ET window (2026-12-14 Monday 09:30 EST = 14:30Z)
    const monMorningEt = new Date('2026-12-14T14:30:00.000Z');
    const tueMorningEt = new Date('2026-12-15T14:30:00.000Z');
    assert.equal(isWithinScheduledCatchUpWindowEt(monMorningEt, 9, 6), true);
    assert.equal(isWithinScheduledCatchUpWindowEt(tueMorningEt, 9, 6), false);
    assert.equal(getScheduledSlotKeyEt(monMorningEt, 9), 'slot-2026-12-14-09ET');
    const nextAfterMon = getNextScheduledSlotEt(monMorningEt, 9);
    assert.equal(nextAfterMon.slotKey, 'slot-2026-12-16-09ET'); // Wednesday 9 AM ET
    recordPass('Mon/Wed/Fri 9:00 AM ET schedule window & slot key generation verified');

    const quotaStore = loadAutopilotStore();
    quotaStore.drafts = [];
    quotaStore.weeklyQuotas = {};
    quotaStore.settings.mode = 'Controlled Auto-Publish';
    quotaStore.settings.weeklyAiLimit = 3;
    quotaStore.settings.weeklyPublishLimit = 3;
    quotaStore.settings.dailyPublishLimit = 3; // Allow testing 3 AI articles in same simulated week
    quotaStore.settings.minQualityScore = 85;
    saveAutopilotStore(quotaStore);

    const currentWeekKey = getIsoWeekKeyEt();

    // AI Article #1 via applyPublishingPolicyToDraft (Auto-Publish)
    const ai1 = makeMockAiDraft(quotaStore, {
      id: 'q-ai-1',
      slug: 'quota-ai-one-household-budgeting',
      title: 'Household Emergency Cash Flow Buffer Planning Guide',
      categoryLabel: 'Banking and Savings',
    });
    assert.ok(ai1.qualityCheck.overallScore >= 85, `Expected >=85, got ${ai1.qualityCheck.overallScore}`);
    await applyPublishingPolicyToDraft(ai1, quotaStore);
    quotaStore.drafts.unshift(ai1);
    assert.equal(
      ai1.status,
      'Published',
      `Expected Published, got ${ai1.status}. failureNote=${ai1.failureNote} qc=${JSON.stringify(ai1.qualityCheck)}`
    );
    assert.equal(ai1.autoPublished, true);
    assert.equal(
      quotaStore.weeklyQuotas[currentWeekKey]?.aiPublishedCount,
      1,
      'Quota count must increment to 1 immediately after 1st auto-publish'
    );

    // AI Article #2 via applyPublishingPolicyToDraft (Auto-Publish)
    const ai2 = makeMockAiDraft(quotaStore, {
      id: 'q-ai-2',
      slug: 'quota-ai-two-credit-utilization-mechanics',
      title: 'Revolving Credit Card Utilization Billing Cycle Mechanics',
      categoryLabel: 'Credit Cards',
    });
    await applyPublishingPolicyToDraft(ai2, quotaStore);
    quotaStore.drafts.unshift(ai2);
    assert.equal(ai2.status, 'Published');
    assert.equal(quotaStore.weeklyQuotas[currentWeekKey]?.aiPublishedCount, 2);

    // AI Article #3 via Owner approval (publishAutopilotDraft) -> MUST count toward 3/week quota
    const ai3 = makeMockAiDraft(quotaStore, {
      id: 'q-ai-3',
      slug: 'quota-ai-three-auto-financing-terms',
      title: 'Dealer Versus Credit Union Auto Loan Financing Disclosures',
      categoryLabel: 'Auto Loans',
      status: 'Awaiting Approval',
    });
    quotaStore.drafts.unshift(ai3);
    saveAutopilotStore(quotaStore);

    const pub3 = await publishAutopilotDraft(ai3.id);
    assert.equal(pub3.ok, true, `Expected 3rd AI publish to succeed, got: ${JSON.stringify(pub3)}`);
    assert.equal(countAiPublishedInIsoWeek(quotaStore.drafts, currentWeekKey), 3);
    assert.equal(quotaStore.weeklyQuotas[currentWeekKey]?.aiPublishedCount, 3);
    recordPass('First 3 AI articles (auto + owner-approved) reach weekly quota 3/3 cleanly');

    // AI Article #4 -> Held in Awaiting Approval by applyPublishingPolicyToDraft AND blocked by publishAutopilotDraft
    const ai4 = makeMockAiDraft(quotaStore, {
      id: 'q-ai-4',
      slug: 'quota-ai-four-mortgage-escrow-rules',
      title: 'Mortgage Escrow Account Cushion Rules Under RESPA',
      categoryLabel: 'Mortgages',
    });
    await applyPublishingPolicyToDraft(ai4, quotaStore);
    quotaStore.drafts.unshift(ai4);
    assert.equal(ai4.status, 'Awaiting Approval');
    assert.match(ai4.failureNote || '', /weekly AI quota/i);
    saveAutopilotStore(quotaStore);

    const pub4 = await publishAutopilotDraft(ai4.id, true);
    assert.equal(pub4.ok, false);
    assert.equal(pub4.conflict, true);
    assert.match(pub4.error, /Weekly AI publishing limit reached \(3\/3/);
    recordPass('4th AI article blocked from auto-publish and manual owner approval once 3/week quota is full');

    // Manual Owner article in the same week -> MUST remain exempt from 3/week AI quota
    const manualRes = await createManualArticle({
      title: 'Owner Manual Guide on Small Business Cash Reserve Accounts',
      categoryLabel: 'Business Loans',
      excerpt: 'Educational overview of business reserve account liquidity, FDIC coverage verification, and treasury tracking.',
      bodyMarkdown: buildValidMarkdown(),
      publishNow: true,
    });
    assert.equal(manualRes.ok, true);
    if (manualRes.ok) {
      assert.equal(manualRes.draft.sourceType, 'manual');
      assert.equal(manualRes.draft.status, 'Published');
    }
    assert.equal(countAiPublishedInIsoWeek(quotaStore.drafts, currentWeekKey), 3);
    recordPass('Manual Owner-authored article publishes without consuming the 3/week AI quota');

    // ------------------------------------------------------------------
    // 3. FTC-Compliant Affiliate Disclosures
    // ------------------------------------------------------------------
    console.log('\n3. Testing FTC-Compliant Affiliate Disclosures & Offer Metadata');
    const validDisclosure =
      'Affiliate Disclosure: FinovaX may earn compensation if you choose to visit or apply through links to Example Lender. Always confirm current rates directly with the lender.';
    const validMeta = sanitizeAndValidateOfferMeta({
      linkedOfferId: 'offer-dry-1',
      providerName: 'Example Lender',
      productName: 'Personal Installment Loan',
      companyUrl: 'https://www.example.com',
      offerLandingUrl: 'https://www.example.com/loans',
      affiliateTrackingUrl: 'https://track.example.com/offer/1',
      offerExpiresAt: new Date(Date.now() + 7 * 24 * 3600_000).toISOString(),
      ctaLabel: 'Check Current Terms at Example Lender',
      disclosureText: validDisclosure,
      offerExpiredOrPaused: false,
    });
    assert.equal(validMeta.providerName, 'Example Lender');

    assert.throws(
      () =>
        sanitizeAndValidateOfferMeta({
          ...validMeta,
          disclosureText: 'Visit our partner site for details on this product today.',
        }),
      /FTC-aligned affiliate disclosure/i
    );
    assert.throws(
      () =>
        sanitizeAndValidateOfferMeta({
          ...validMeta,
          ctaLabel: 'Get Guaranteed Approval Now',
        }),
      /honest, clear, and free of approval guarantee claims/i
    );
    assert.throws(
      () =>
        sanitizeAndValidateOfferMeta({
          ...validMeta,
          affiliateTrackingUrl: 'http://insecure.example.com/track',
        }),
      /valid HTTPS address/i
    );
    recordPass('Enforces FTC disclosure wording, honest CTA copy, and HTTPS-only URLs');

    // ------------------------------------------------------------------
    // 4. Affiliate CTA Suppression When Offers Are Unavailable
    // ------------------------------------------------------------------
    console.log('\n4. Testing Affiliate CTA Suppression (Paused & Expired Offers)');
    const activeExpiryIso = new Date(Date.now() + 5 * 24 * 3600_000).toISOString();
    const pastExpiryIso = new Date(Date.now() - 3600_000).toISOString();

    // Blocking initial publish of expired or paused offer
    assert.throws(
      () =>
        sanitizeAndValidateOfferMeta(
          { ...validMeta, offerExpiresAt: pastExpiryIso },
          Date.now(),
          true
        ),
      /expired or paused affiliate CTA/i
    );
    assert.throws(
      () =>
        sanitizeAndValidateOfferMeta(
          validMeta,
          Date.now(),
          true,
          new Set(['offer-dry-1'])
        ),
      /expired or paused affiliate CTA/i
    );

    const offerStore = loadAutopilotStore();
    const publishedOfferDraft = makeMockAiDraft(offerStore, {
      id: 'offer-pub-1',
      slug: 'example-lender-installment-guide',
      title: 'Example Lender Personal Installment Loan Cost Guide',
      categoryLabel: 'Personal Loans',
      status: 'Published',
      publishedAt: new Date().toISOString(),
      expiresAt: computeExpiresAtIso(new Date().toISOString()),
      offerMeta: validMeta,
    });
    offerStore.drafts.unshift(publishedOfferDraft);
    offerStore.pausedOfferIds = [];
    saveAutopilotStore(offerStore);

    // Active state -> CTA preserved
    const activePublic = buildAndValidatePublicArticleRecord(publishedOfferDraft, false, Date.now());
    assert.equal(activePublic.offerMeta?.affiliateTrackingUrl, validMeta.affiliateTrackingUrl);
    assert.equal(activePublic.offerMeta?.offerExpiredOrPaused, false);
    assert.equal('ownerId' in (activePublic as unknown as Record<string, unknown>), false);

    // Expired timestamp -> CTA suppressed automatically in public record
    const expiredPublic = buildAndValidatePublicArticleRecord(
      publishedOfferDraft,
      false,
      Date.parse(validMeta.offerExpiresAt!) + 1000
    );
    assert.equal(expiredPublic.offerMeta?.affiliateTrackingUrl, null);
    assert.equal(expiredPublic.offerMeta?.offerExpiredOrPaused, true);
    assert.equal(expiredPublic.offerMeta?.ctaLabel, 'Offer Currently Paused or Expired');

    // Paused via syncOfferStatesWithStore -> CTA suppressed even without pausedOfferIds passed to validator
    const pauseSync = await syncOfferStatesWithStore({ pausedOfferIds: ['offer-dry-1'] });
    assert.equal(pauseSync.updatedDraftCount, 1);
    const updatedPausedDraft = loadAutopilotStore().drafts.find((d) => d.id === 'offer-pub-1')!;
    assert.equal(updatedPausedDraft.offerMeta?.offerExpiredOrPaused, true);
    assert.equal(isOfferExpiredOrPausedNow(updatedPausedDraft.offerMeta), true);

    const pausedPublic = buildAndValidatePublicArticleRecord(updatedPausedDraft, false, Date.now());
    assert.equal(pausedPublic.offerMeta?.affiliateTrackingUrl, null);
    assert.equal(pausedPublic.offerMeta?.offerExpiredOrPaused, true);
    assert.equal(pausedPublic.offerMeta?.ctaLabel, 'Offer Currently Paused or Expired');

    // Unpaused via syncOfferStatesWithStore -> CTA restored cleanly
    const unpauseSync = await syncOfferStatesWithStore({ pausedOfferIds: [] });
    assert.equal(unpauseSync.updatedDraftCount, 1);
    const restoredDraft = loadAutopilotStore().drafts.find((d) => d.id === 'offer-pub-1')!;
    const restoredPublic = buildAndValidatePublicArticleRecord(restoredDraft, false, Date.now());
    assert.equal(restoredPublic.offerMeta?.offerExpiredOrPaused, false);
    assert.equal(restoredPublic.offerMeta?.affiliateTrackingUrl, validMeta.affiliateTrackingUrl);
    recordPass('Suppresses affiliateTrackingUrl on expired/paused offers and restores on unpause');

    // ------------------------------------------------------------------
    // 5. Scheduler Duplicate-Run Prevention & Uniqueness Guards
    // ------------------------------------------------------------------
    console.log('\n5. Testing Scheduler Duplicate-Run Prevention & Uniqueness');
    const concStore = loadAutopilotStore();
    concStore.sources = [
      {
        id: 'mock-rss',
        name: 'Mock Fed RSS',
        organization: 'Federal Reserve',
        url: 'https://93.184.216.34/feeds/press_all.xml',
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
    concStore.researchQueue = [];
    saveAutopilotStore(concStore);

    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      await new Promise((r) => setTimeout(r, 150));
      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Mock Feed</title><item><title>Federal Consumer Credit Reporting Oversight Notice</title><link>https://93.184.216.34/newsroom/credit-oversight-notice</link><pubDate>${new Date().toUTCString()}</pubDate><description>Official educational update on consumer credit file accuracy.</description></item></channel></rss>`,
        { status: 200, headers: { 'content-type': 'application/xml' } }
      );
    }) as typeof fetch;

    try {
      const p1 = runAutopilotCycle({ trigger: 'manual', discoverOnly: true });
      // Wait briefly so activeRunPromise is assigned before launching 2nd concurrent cycle
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(isSchedulerRunning(), true);
      const p2 = await runAutopilotCycle({ trigger: 'scheduled', discoverOnly: true });
      const log1 = await p1;
      assert.equal(p2.status, 'skipped');
      assert.match(p2.message, /already in progress/i);
      assert.equal(log1.status, 'success', `Expected success, got ${log1.status}: ${log1.errors.join(' | ')}`);
      assert.equal(log1.topicsDiscovered, 1);
      assert.equal(isSchedulerRunning(), false);

      // Re-running with the same feed item URL does not re-queue a duplicate topic
      const logRepeat = await runAutopilotCycle({ trigger: 'scheduled', discoverOnly: true });
      assert.equal(logRepeat.status, 'success');
      assert.equal(logRepeat.topicsDiscovered, 0);
    } finally {
      globalThis.fetch = originalFetch;
    }

    // Slot-key & slug collision protection
    const slotKey = 'slot-2026-12-16-09ET';
    const existingSlotted = makeMockAiDraft(concStore, {
      id: 'slot-owner-1',
      slug: 'unique-slotted-article',
      title: 'Unique Scheduled Slot Article',
      scheduleSlotKey: slotKey,
    });
    concStore.drafts.push(existingSlotted);

    const duplicateSlotCandidate = makeMockAiDraft(concStore, {
      id: 'slot-owner-2',
      slug: 'another-slug-same-slot',
      title: 'Second Article Trying Same Slot',
      scheduleSlotKey: slotKey,
    });
    assert.throws(
      () =>
        validateContentArticleForWrite(duplicateSlotCandidate, {
          existingDrafts: concStore.drafts,
          knownBaselineSlugs: new Set(),
        }),
      /Scheduled slot .* is already occupied/i
    );

    const duplicateSlugCandidate = makeMockAiDraft(concStore, {
      id: 'dup-slug-1',
      slug: 'unique-slotted-article',
      title: 'Completely Different Title With Duplicate Slug',
    });
    assert.throws(
      () =>
        validateContentArticleForWrite(duplicateSlugCandidate, {
          existingDrafts: concStore.drafts,
          knownBaselineSlugs: new Set(),
        }),
      /Duplicate slug/i
    );

    const dupTitleCheck = findClosestDuplicate(
      'Unique Scheduled Slot Article',
      null,
      concStore
    );
    assert.equal(dupTitleCheck.similarityScore, 1);

    // Duplicate publish attempt on already Published article
    const dupPub = await publishAutopilotDraft('offer-pub-1');
    assert.equal(dupPub.ok, false);
    assert.equal(dupPub.conflict, true);
    recordPass('Prevents concurrent runAutopilotCycle overlap, duplicate slotKeys, duplicate slugs, and re-publishing');

    // ------------------------------------------------------------------
    // 6. Draft Quality Gate & Compliance Safeguards
    // ------------------------------------------------------------------
    console.log('\n6. Testing Quality Gate & Financial Safety Checks');
    const qStore = loadAutopilotStore();

    // High-quality compliant draft
    const goodDraft = makeMockAiDraft(qStore, {
      id: 'qg-good',
      slug: 'qg-good-savings-guide',
      title: 'Comparing High-Yield Savings Disclosures and APY Rules',
      categoryLabel: 'Banking and Savings',
    });
    assert.ok(goodDraft.qualityCheck.overallScore >= 85);
    assert.equal(goodDraft.qualityCheck.passed, true);
    assert.equal(goodDraft.qualityCheck.riskLevel, 'low');

    // Thin/incomplete draft (<380 words) -> falls below 85 minimum and fails audit
    const thinDraft = makeMockAiDraft(qStore, {
      id: 'qg-thin',
      slug: 'qg-thin-savings-guide',
      title: 'Short Incomplete Consumer Banking Overview',
      categoryLabel: 'Banking and Savings',
      bodyMarkdown:
        '## Short Summary\n\nThis short educational note explains bank account disclosures briefly. Always verify terms directly with a licensed provider.',
      qualityCheck: undefined,
    });
    assert.ok(thinDraft.qualityCheck.overallScore < 85);
    assert.equal(thinDraft.qualityCheck.passed, false);

    // Prohibited guarantee / fabricated rate claim + missing HTTPS source
    const unsafeDraft = makeMockAiDraft(qStore, {
      id: 'qg-unsafe',
      slug: 'qg-unsafe-claim',
      title: 'Unsafe Guaranteed Loan Claim',
      bodyMarkdown:
        'Apply today for guaranteed approval with Acme Bank at a verified APR of 4.99% and zero risk.',
      sourceReferences: [],
      qualityCheck: undefined,
    });
    assert.ok(unsafeDraft.qualityCheck.overallScore < 85);
    assert.equal(unsafeDraft.qualityCheck.passed, false);
    assert.equal(unsafeDraft.qualityCheck.riskLevel, 'high');
    assert.ok(unsafeDraft.qualityCheck.blockingIssues.length >= 2);
    assert.throws(
      () =>
        validateContentArticleForWrite(
          {
            ...unsafeDraft,
            status: 'Published',
            publishedAt: new Date().toISOString(),
            expiresAt: computeExpiresAtIso(new Date().toISOString()),
          },
          { existingDrafts: [], knownBaselineSlugs: new Set() }
        ),
      /below the required minimum of 85\/100/i
    );

    // High-risk regulatory/FOMC topic -> passes score >= 85 but requires owner approval
    const highRiskDraft = makeMockAiDraft(qStore, {
      id: 'qg-high-risk',
      slug: 'qg-high-risk-fomc-rate',
      title: 'What the FOMC Federal Funds Rate Cut Means for Savers',
      bodyMarkdown: buildValidMarkdown(
        'This summary explains how an FOMC federal funds rate change influences variable deposit rates.'
      ),
      categoryLabel: 'Banking and Savings',
      qualityCheck: undefined,
    });
    assert.ok(highRiskDraft.qualityCheck.overallScore >= 85);
    assert.equal(highRiskDraft.qualityCheck.riskLevel, 'high');
    assert.equal(highRiskDraft.qualityCheck.requiresOwnerApproval, true);

    qStore.settings.mode = 'Controlled Auto-Publish';
    qStore.settings.requireApprovalForHighRisk = true;
    await applyPublishingPolicyToDraft(highRiskDraft, qStore);
    assert.equal(highRiskDraft.status, 'Awaiting Approval');
    assert.equal(highRiskDraft.autoPublished, false);
    recordPass('Quality gate scores >=85 cleanly, blocks prohibited/unsourced claims, and holds high-risk topics');

    console.log(`\nALL ${passedChecks} DRY-RUN CHECKS PASSED (0 production mutations, 0 live AI/API credits spent).`);
  } finally {
    fs.rmSync(TEMP_DIR, { recursive: true, force: true });
  }
}

runDryRunTests().catch((err) => {
  console.error('\nDRY-RUN FAILED:', err);
  process.exit(1);
});
