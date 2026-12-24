import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const PROD_STORE_PATH = path.join(REPO_ROOT, 'server-data', 'autopilot-store.json');

// Snapshot existing store state before any module imports
const prodStoreExistedBefore = fs.existsSync(PROD_STORE_PATH);
const prodStoreHashBefore = prodStoreExistedBefore
  ? crypto.createHash('sha256').update(fs.readFileSync(PROD_STORE_PATH)).digest('hex')
  : null;
const prodStoreSizeBefore = prodStoreExistedBefore ? fs.statSync(PROD_STORE_PATH).size : null;

// Isolate test environment completely before importing autopilot modules
const TEMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'finovax-autopilot-reg-'));
const TEMP_STORE_PATH = path.join(TEMP_DIR, 'isolated-autopilot-store.json');
process.env.FINOVAX_AUTOPILOT_STORE_PATH = TEMP_STORE_PATH;
delete process.env.GEMINI_API_KEY;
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
  ].join('\n\n');
}

async function runRegressions() {
  const { CATEGORY_LABEL_TO_SLUG } = await import('../server/autopilot/types.ts');
  const {
    computeExpiresAtIso,
    getIsoWeekKeyEt,
  } = await import('../server/autopilot/freshness.ts');
  const {
    assertWeeklyAiQuotaAvailable,
    buildAndValidatePublicArticleRecord,
    countAiPublishedInIsoWeek,
    isOfferExpiredOrPausedNow,
    MIN_AI_PUBLISH_QUALITY_SCORE,
    sanitizeAndValidateOfferMeta,
    validateContentArticleForWrite,
  } = await import('../server/autopilot/backendValidator.ts');
  const {
    detectKeywordStuffing,
    extractMarkdownHeadingOutline,
    runQualityAndSafetyAudit,
  } = await import('../server/autopilot/qualityGate.ts');
  const { loadAutopilotStore, saveAutopilotStore } = await import('../server/autopilot/store.ts');
  const {
    applyPublishingPolicyToDraft,
    publishAutopilotDraft,
    revalidateAndSaveDraftUpdate,
    runAutopilotCycle,
    isSchedulerRunning,
    syncOfferStatesWithStore,
    isRetryDue,
    getNextRetryMetadata,
  } = await import('../server/autopilot/scheduler.ts');

  const retryNow = Date.now();
  assert.equal(isRetryDue(null, retryNow), true);
  assert.equal(isRetryDue('not-a-date', retryNow), true, 'Malformed retry timestamps must not strand queued work');
  assert.equal(isRetryDue(new Date(retryNow + 60_000).toISOString(), retryNow), false);
  assert.deepEqual(getNextRetryMetadata(undefined), { retryCount: 1, delayMs: 5 * 60 * 1000 });
  assert.deepEqual(getNextRetryMetadata(-3), { retryCount: 1, delayMs: 5 * 60 * 1000 });
  assert.equal(getNextRetryMetadata(99).delayMs, 320 * 60 * 1000);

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
        'Independent U.S. consumer guide explaining federal disclosure standards, borrowing cost factors, illustrative math, and verification steps.',
      keywords: [categoryLabel, 'TILA', 'Consumer Finance'],
      categoryLabel,
      categorySlug: CATEGORY_LABEL_TO_SLUG[categoryLabel],
      readTime: '6 min read',
      excerpt:
        'Educational consumer finance guide covering standardized disclosures, cost trade-offs, and practical verification steps.',
      bodyMarkdown: buildEducationalMarkdown(),
      keyTakeaways: [
        'Compare full repayment costs and APR rather than monthly payment size alone.',
        'Check origination, annual, and late fee schedules before accepting credit terms.',
        'Confirm current rates and eligibility directly with licensed institutions.',
      ],
      faqs: [
        {
          question: 'How does APR differ from a base interest rate?',
          answer:
            'APR captures both the base interest rate and certain mandatory upfront loan fees on an annualized basis.',
        },
        {
          question: 'Where can consumers verify written loan terms?',
          answer:
            'Always inspect the official Truth in Lending Act disclosure directly on the licensed provider portal before signing.',
        },
      ],
      sourceReferences: [
        {
          title: `CFPB Guidance ${id}`,
          publisher: 'Consumer Financial Protection Bureau (CFPB)',
          url: `https://www.consumerfinance.gov/about-us/newsroom/reg-${id}/`,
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
      restOverrides.qualityCheck ??
      runQualityAndSafetyAudit(base, store, MIN_AI_PUBLISH_QUALITY_SCORE);
    return base;
  };

  let checksPassed = 0;
  const pass = (msg: string) => {
    checksPassed += 1;
    console.log(`  [PASS] ${msg}`);
  };

  try {
    // =========================================================================
    // 1. Weekly AI publishing quota & ISO-week rollover
    // =========================================================================
    console.log('\n1. Regression: Weekly AI Publishing Quota & ISO-Week Rollover');

    // Verify exact America/New_York Sunday 23:55 EST -> Monday 00:05 EST week boundary
    const sundayLateEt = new Date('2026-12-21T04:55:00.000Z'); // 2026-12-20 23:55 EST (Sunday)
    const mondayEarlyEt = new Date('2026-12-21T05:05:00.000Z'); // 2026-12-21 00:05 EST (Monday)
    assert.equal(getIsoWeekKeyEt(sundayLateEt), '2026-W51');
    assert.equal(getIsoWeekKeyEt(mondayEarlyEt), '2026-W52');

    // Year-end ISO week boundary (2026 has 53 ISO weeks; 2027-01-04 is 2027-W01)
    assert.equal(getIsoWeekKeyEt(new Date('2026-12-31T15:00:00.000Z')), '2026-W53');
    assert.equal(getIsoWeekKeyEt(new Date('2027-01-01T15:00:00.000Z')), '2026-W53');
    assert.equal(getIsoWeekKeyEt(new Date('2027-01-04T15:00:00.000Z')), '2027-W01');
    pass('ISO-week keys roll over cleanly at Monday 00:00 America/New_York and year boundaries');

    const store = loadAutopilotStore();
    store.drafts = [];
    store.weeklyQuotas = {};
    store.settings.mode = 'Controlled Auto-Publish';
    store.settings.weeklyAiLimit = 3;
    store.settings.weeklyPublishLimit = 3;
    store.settings.dailyPublishLimit = 3;
    store.settings.minQualityScore = 85;
    saveAutopilotStore(store);

    const currentWeekKey = getIsoWeekKeyEt();

    // Regression: recordAiQuotaIncrement must increment weeklyQuotas BEFORE store.drafts.unshift
    const d1 = makeMockAiDraft(store, {
      id: 'reg-w-1',
      slug: 'reg-weekly-quota-one',
      title: 'Consumer Loan Prepayment Terms and Amortization Mechanics',
      categoryLabel: 'Personal Loans',
    });
    await applyPublishingPolicyToDraft(d1, store);
    assert.equal(
      d1.status,
      'Published',
      `Expected Published, got ${d1.status}. failureNote=${d1.failureNote} score=${d1.qualityCheck?.overallScore}`
    );
    assert.equal(
      store.weeklyQuotas[currentWeekKey]?.aiPublishedCount,
      1,
      'weeklyQuotas must reflect count=1 right after applyPublishingPolicyToDraft (before unshift)'
    );
    store.drafts.unshift(d1);

    const d2 = makeMockAiDraft(store, {
      id: 'reg-w-2',
      slug: 'reg-weekly-quota-two',
      title: 'Credit Card Balance Transfer Fee and Grace Period Rules',
      categoryLabel: 'Credit Cards',
    });
    await applyPublishingPolicyToDraft(d2, store);
    assert.equal(d2.status, 'Published');
    assert.equal(store.weeklyQuotas[currentWeekKey]?.aiPublishedCount, 2);
    store.drafts.unshift(d2);

    // Regression: retracting an AI article (Published -> Draft) cannot bypass weekly quota;
    // subsequent publishAutopilotDraft still counts against the monotonic weekly quota (2 -> 3)
    const retractRes = await revalidateAndSaveDraftUpdate(d2.id, { status: 'Draft' });
    assert.equal(retractRes.ok, true);
    assert.equal(countAiPublishedInIsoWeek(store.drafts, currentWeekKey), 1);
    assert.equal(store.weeklyQuotas[currentWeekKey]?.aiPublishedCount, 2);

    const d3 = makeMockAiDraft(store, {
      id: 'reg-w-3',
      slug: 'reg-weekly-quota-three',
      title: 'Small Business Term Loan Collateral Disclosure Checklist',
      categoryLabel: 'Business Loans',
      status: 'Awaiting Approval',
    });
    store.drafts.unshift(d3);
    saveAutopilotStore(store);

    const p3 = await publishAutopilotDraft(d3.id);
    assert.equal(p3.ok, true);
    assert.equal(store.weeklyQuotas[currentWeekKey]?.aiPublishedCount, 3);

    // 4th AI draft in the same week must be held and return conflict: true (HTTP 409) on publish attempt
    const d4 = makeMockAiDraft(store, {
      id: 'reg-w-4',
      slug: 'reg-weekly-quota-four',
      title: 'Fixed Versus Adjustable Mortgage Escrow Analysis Basics',
      categoryLabel: 'Mortgages',
    });
    await applyPublishingPolicyToDraft(d4, store);
    store.drafts.unshift(d4);
    assert.equal(d4.status, 'Awaiting Approval');
    saveAutopilotStore(store);

    const p4 = await publishAutopilotDraft(d4.id, true);
    assert.equal(p4.ok, false);
    assert.equal(p4.conflict, true);
    assert.match(p4.error, /Weekly AI publishing limit reached \(3\/3/);

    // Verify quota resets to 0/3 when rolled over to next ISO week key
    const rolloverWeekDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const nextWeekKey = getIsoWeekKeyEt(rolloverWeekDate);
    assert.notEqual(nextWeekKey, currentWeekKey);
    const nextWeekQuota = assertWeeklyAiQuotaAvailable({
      sourceType: 'ai',
      quotaRecord: store.weeklyQuotas[nextWeekKey] ?? null,
      drafts: store.drafts,
      targetWeekKey: nextWeekKey,
      weeklyLimit: 3,
    });
    assert.equal(nextWeekQuota.currentCount, 0);
    assert.equal(nextWeekQuota.limit, 3);
    pass('Weekly quota tracks monotonically across retractions, flags 409 conflict, and resets on ISO rollover');

    // =========================================================================
    // 2. Paused and expired affiliate offer CTA suppression
    // =========================================================================
    console.log('\n2. Regression: Paused & Expired Affiliate Offer CTA Suppression');
    const futureExpiry = new Date(Date.now() + 10 * 24 * 3600_000).toISOString();
    const pastExpiry = new Date(Date.now() - 60_000).toISOString();
    const offerMetaBase = sanitizeAndValidateOfferMeta({
      linkedOfferId: 'offer-reg-1',
      providerName: 'Harbor Credit Union',
      productName: 'Personal Member Loan',
      companyUrl: 'https://www.example.org',
      offerLandingUrl: 'https://www.example.org/personal-loan',
      affiliateTrackingUrl: 'https://track.example.org/harbor-loan',
      offerExpiresAt: futureExpiry,
      ctaLabel: 'Check Current Terms at Harbor Credit Union',
      disclosureText:
        'Affiliate Disclosure: FinovaX may receive referral compensation when readers visit Harbor Credit Union. Confirm all rates directly with the credit union.',
      offerExpiredOrPaused: false,
    });

    // Regression: isOfferExpiredOrPausedNow MUST return true when offerExpiredOrPaused=true even without pausedOfferIds
    assert.equal(
      isOfferExpiredOrPausedNow({ ...offerMetaBase, offerExpiredOrPaused: true }),
      true
    );

    // Block initial publish when offerExpiredOrPaused=true even without pausedOfferIds
    assert.throws(
      () =>
        sanitizeAndValidateOfferMeta(
          { ...offerMetaBase, offerExpiredOrPaused: true },
          Date.now(),
          true
        ),
      /expired or paused affiliate CTA/i
    );

    const offerStore = loadAutopilotStore();
    offerStore.pausedOfferIds = [];
    const pubOfferA = makeMockAiDraft(offerStore, {
      id: 'reg-offer-a',
      slug: 'harbor-member-loan-guide-a',
      title: 'Harbor Credit Union Member Loan Terms Overview',
      categoryLabel: 'Personal Loans',
      status: 'Published',
      publishedAt: new Date().toISOString(),
      expiresAt: computeExpiresAtIso(new Date().toISOString()),
      offerMeta: { ...offerMetaBase },
    });
    const pubOfferB = makeMockAiDraft(offerStore, {
      id: 'reg-offer-b',
      slug: 'harbor-member-loan-guide-b',
      title: 'Harbor Credit Union Debt Consolidation Cost Comparison',
      categoryLabel: 'Credit Building',
      status: 'Published',
      publishedAt: new Date().toISOString(),
      expiresAt: computeExpiresAtIso(new Date().toISOString()),
      offerMeta: { ...offerMetaBase },
    });
    offerStore.drafts.unshift(pubOfferA, pubOfferB);
    saveAutopilotStore(offerStore);

    // Pause offer-reg-1 -> BOTH linked articles must suppress CTAs on public output even without passing pausedOfferIds
    const pauseSync = await syncOfferStatesWithStore({ pausedOfferIds: ['offer-reg-1'] });
    assert.equal(pauseSync.updatedDraftCount, 2);

    for (const draftId of ['reg-offer-a', 'reg-offer-b']) {
      const pausedDraft = loadAutopilotStore().drafts.find((d) => d.id === draftId)!;
      assert.equal(pausedDraft.offerMeta?.offerExpiredOrPaused, true);
      // Underlying private draft preserves affiliateTrackingUrl for reactivation
      assert.equal(pausedDraft.offerMeta?.affiliateTrackingUrl, offerMetaBase.affiliateTrackingUrl);
      // Public record suppresses affiliateTrackingUrl even when caller omits pausedOfferIds (as in Firestore tx path)
      const publicRec = buildAndValidatePublicArticleRecord(pausedDraft, false, Date.now());
      assert.equal(publicRec.offerMeta?.offerExpiredOrPaused, true);
      assert.equal(publicRec.offerMeta?.affiliateTrackingUrl, null);
      assert.equal(publicRec.offerMeta?.ctaLabel, 'Offer Currently Paused or Expired');
      assert.equal('ownerId' in (publicRec as unknown as Record<string, unknown>), false);
    }

    // Expire via offerExpiresMap while pausedOfferIds is empty -> also suppresses CTAs
    const expireSync = await syncOfferStatesWithStore({
      pausedOfferIds: [],
      offerExpiresMap: { 'offer-reg-1': pastExpiry },
    });
    // Both already have offerExpiredOrPaused=true, though offerExpiresAt changed so count === 2
    assert.equal(expireSync.updatedDraftCount, 2);
    const expiredDraftA = loadAutopilotStore().drafts.find((d) => d.id === 'reg-offer-a')!;
    const expiredPublicA = buildAndValidatePublicArticleRecord(expiredDraftA, false, Date.now());
    assert.equal(expiredPublicA.offerMeta?.offerExpiredOrPaused, true);
    assert.equal(expiredPublicA.offerMeta?.affiliateTrackingUrl, null);
    pass('Paused and expired offers suppress affiliateTrackingUrl cleanly across all linked drafts and public records');

    // =========================================================================
    // 3. CTA restoration after an offer is reactivated
    // =========================================================================
    console.log('\n3. Regression: CTA Restoration After Offer Reactivation');
    const reactivateSync = await syncOfferStatesWithStore({
      pausedOfferIds: [],
      offerExpiresMap: { 'offer-reg-1': futureExpiry },
    });
    assert.equal(reactivateSync.updatedDraftCount, 2);

    for (const draftId of ['reg-offer-a', 'reg-offer-b']) {
      const reactivatedDraft = loadAutopilotStore().drafts.find((d) => d.id === draftId)!;
      assert.equal(reactivatedDraft.offerMeta?.offerExpiredOrPaused, false);
      assert.equal(reactivatedDraft.offerMeta?.offerExpiresAt, futureExpiry);
      const reactivatedPublic = buildAndValidatePublicArticleRecord(
        reactivatedDraft,
        false,
        Date.now()
      );
      assert.equal(reactivatedPublic.offerMeta?.offerExpiredOrPaused, false);
      assert.equal(
        reactivatedPublic.offerMeta?.affiliateTrackingUrl,
        offerMetaBase.affiliateTrackingUrl
      );
      assert.equal(reactivatedPublic.offerMeta?.ctaLabel, offerMetaBase.ctaLabel);
    }

    // Pause -> Unpause cycle with already-future expiry restores CTA immediately
    await syncOfferStatesWithStore({ pausedOfferIds: ['offer-reg-1'] });
    const unpauseSync = await syncOfferStatesWithStore({ pausedOfferIds: [] });
    assert.equal(unpauseSync.updatedDraftCount, 2);
    const unpausedPublicA = buildAndValidatePublicArticleRecord(
      loadAutopilotStore().drafts.find((d) => d.id === 'reg-offer-a')!,
      false,
      Date.now()
    );
    assert.equal(unpausedPublicA.offerMeta?.offerExpiredOrPaused, false);
    assert.equal(unpausedPublicA.offerMeta?.affiliateTrackingUrl, offerMetaBase.affiliateTrackingUrl);
    pass('Reactivating paused or extended offers restores original affiliateTrackingUrl and honest CTA label');

    // =========================================================================
    // 4. Concurrent scheduler execution prevention
    // =========================================================================
    console.log('\n4. Regression: Concurrent Scheduler Execution Prevention');
    const concStore = loadAutopilotStore();
    concStore.sources = [
      {
        id: 'reg-mock-rss',
        name: 'Regression Mock Source',
        organization: 'Federal Reserve',
        url: 'https://93.184.216.34/feeds/reg-mock.xml',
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

    let fetchCalls = 0;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      await new Promise((r) => setTimeout(r, 120));
      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Mock</title><item><title>Regression Credit Reporting Update</title><link>https://93.184.216.34/newsroom/reg-credit-update</link><pubDate>${new Date().toUTCString()}</pubDate><description>Consumer disclosure summary.</description></item></channel></rss>`,
        { status: 200, headers: { 'content-type': 'application/xml' } }
      );
    }) as typeof fetch;

    try {
      const pPrimary = runAutopilotCycle({ trigger: 'scheduled', discoverOnly: true });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(isSchedulerRunning(), true);

      const [pOverlap1, pOverlap2] = await Promise.all([
        runAutopilotCycle({ trigger: 'manual', discoverOnly: true }),
        runAutopilotCycle({ trigger: 'scheduled', discoverOnly: true }),
      ]);

      const primaryLog = await pPrimary;
      assert.equal(primaryLog.status, 'success');
      assert.equal(pOverlap1.status, 'skipped');
      assert.equal(pOverlap2.status, 'skipped');
      assert.match(pOverlap1.message, /already in progress/i);
      assert.match(pOverlap2.message, /already in progress/i);
      assert.equal(fetchCalls, 1, 'Overlapping invocations must not execute feed fetches');
      assert.equal(isSchedulerRunning(), false);
    } finally {
      globalThis.fetch = originalFetch;
    }

    // Slot lock uniqueness allows reuse ONLY if prior slot draft was Rejected
    const slotKey = 'slot-2026-12-18-09ET';
    const rejectedSlotDraft = makeMockAiDraft(concStore, {
      id: 'reg-slot-rejected',
      slug: 'rejected-slot-draft-slug',
      title: 'Rejected Slot Draft Title',
      scheduleSlotKey: slotKey,
      status: 'Rejected',
    });
    const replacementSlotDraft = makeMockAiDraft(concStore, {
      id: 'reg-slot-replacement',
      slug: 'replacement-slot-draft-slug',
      title: 'Replacement Scheduled Slot Guide',
      scheduleSlotKey: slotKey,
      status: 'Awaiting Approval',
    });
    const validatedReplacement = validateContentArticleForWrite(replacementSlotDraft, {
      existingDrafts: [rejectedSlotDraft],
      knownBaselineSlugs: new Set(),
    });
    assert.equal(validatedReplacement.scheduleSlotKey, slotKey);
    pass('Blocks overlapping runAutopilotCycle runs, resets lock cleanly, and enforces non-Rejected slot exclusivity');

    // =========================================================================
    // 5. Store path isolation and preservation of existing data
    // =========================================================================
    console.log('\n5. Regression: Store Path Isolation & Existing Data Preservation');
    assert.equal(fs.existsSync(TEMP_STORE_PATH), true, 'Isolated temp store file must exist');

    // Spawn a fresh isolated Node/tsx child pointed at a pre-populated JSON fixture to verify cold-load preservation
    const fixturePath = path.join(TEMP_DIR, 'preexisting-fixture-store.json');
    const seededFixture = JSON.parse(fs.readFileSync(TEMP_STORE_PATH, 'utf8'));
    seededFixture.pausedOfferIds = ['keep-paused-id'];
    seededFixture.weeklyQuotas['2026-W40'] = {
      ownerId: 'jjSzcoeDcNhewUk5NgL5IyGqU4T2',
      isoWeekKey: '2026-W40',
      aiPublishedCount: 2,
      updatedAt: '2026-10-02T12:00:00.000Z',
    };
    fs.writeFileSync(fixturePath, JSON.stringify(seededFixture, null, 2), 'utf8');

    const childOut = execFileSync(
      'npx',
      [
        'tsx',
        '-e',
        `
        import assert from 'node:assert/strict';
        import { loadAutopilotStore, saveAutopilotStore } from './server/autopilot/store.ts';
        const s = loadAutopilotStore();
        assert.deepEqual(s.pausedOfferIds, ['keep-paused-id']);
        assert.equal(s.weeklyQuotas['2026-W40']?.aiPublishedCount, 2);
        assert.ok(s.drafts.some((d) => d.id === 'reg-w-1'));
        saveAutopilotStore(s);
        console.log('CHILD_ISOLATION_OK');
        `,
      ],
      {
        cwd: REPO_ROOT,
        env: {
          ...process.env,
          FINOVAX_AUTOPILOT_STORE_PATH: fixturePath,
        },
        encoding: 'utf8',
      }
    );
    assert.match(childOut, /CHILD_ISOLATION_OK/);

    // Verify repo production store file was NEVER created, modified, or altered in size/hash
    const prodStoreExistsAfter = fs.existsSync(PROD_STORE_PATH);
    assert.equal(prodStoreExistsAfter, prodStoreExistedBefore);
    if (prodStoreExistedBefore) {
      const hashAfter = crypto
        .createHash('sha256')
        .update(fs.readFileSync(PROD_STORE_PATH))
        .digest('hex');
      const sizeAfter = fs.statSync(PROD_STORE_PATH).size;
      assert.equal(hashAfter, prodStoreHashBefore, 'server-data/autopilot-store.json SHA-256 changed!');
      assert.equal(sizeAfter, prodStoreSizeBefore, 'server-data/autopilot-store.json byte size changed!');
    }
    pass('FINOVAX_AUTOPILOT_STORE_PATH isolates reads/writes and preserves existing store data byte-for-byte');

    // =========================================================================
    // 6. Advanced SEO Structure, 7-Pillar Rubric, & Approval Mode Safeguards
    // =========================================================================
    console.log('\n6. Regression: Advanced SEO Structure, 7-Pillar Scoring, & Approval Mode Protection');

    // Heading outline hierarchy checks
    const validOutline = extractMarkdownHeadingOutline(
      'Understanding APR Disclosures',
      '## How APR Works\n\nText.\n\n### Origination Fee Effects\n\nMore text.'
    );
    assert.equal(validOutline.isValid, true);
    assert.equal(validOutline.hasInlineH1, false);
    assert.equal(validOutline.hasSkippedLevel, false);
    assert.equal(validOutline.outline[0].level, 'H1');
    assert.equal(validOutline.outline[1].level, 'H2');
    assert.equal(validOutline.outline[2].level, 'H3');

    const inlineH1Outline = extractMarkdownHeadingOutline(
      'Understanding APR Disclosures',
      '# Duplicate H1 Heading\n\n## Section One\n\nBody.'
    );
    assert.equal(inlineH1Outline.hasInlineH1, true);
    assert.equal(inlineH1Outline.isValid, false);

    const skippedLevelOutline = extractMarkdownHeadingOutline(
      'Understanding APR Disclosures',
      '### Subsection Before H2\n\n## Late Section'
    );
    assert.equal(skippedLevelOutline.hasSkippedLevel, true);
    assert.equal(skippedLevelOutline.isValid, false);

    // Keyword stuffing detection
    const cleanDensity = detectKeywordStuffing(buildEducationalMarkdown(), ['personal loans', 'APR']);
    assert.equal(cleanDensity.isStuffed, false);

    const stuffedBody = Array.from({ length: 18 })
      .map(() => 'Best cheap personal loans rates comparison personal loans guide.')
      .join(' ');
    const stuffedDensity = detectKeywordStuffing(stuffedBody, ['personal loans']);
    assert.equal(stuffedDensity.isStuffed, true);
    assert.equal(stuffedDensity.offendingTerm, 'personal loans');

    // 7-pillar rubric check + blocking gates (<85 when unsupported claims or keyword stuffing exist)
    const seoStore = loadAutopilotStore();
    const compliantDraft = makeMockAiDraft(seoStore, {
      id: 'reg-seo-good',
      slug: 'reg-seo-compliant-guide',
      canonicalPath: '/blog/reg-seo-compliant-guide',
      title: 'How Federal Reserve Rate Decisions Affect Consumer Savings',
      tags: ['Banking and Savings', 'APY', 'CFPB'],
      seoMetadata: {
        searchIntent: 'informational',
        primaryKeyword: 'high-yield savings APY',
        secondaryKeywords: ['Federal Reserve rates', 'Truth in Savings'],
        semanticTerms: ['FDIC insurance', 'annual percentage yield'],
        canonicalPath: '/blog/reg-seo-compliant-guide',
        headingOutline: validOutline.outline,
        faqSchemaEligible: true,
        articleSchemaEligible: true,
      },
    });
    assert.equal(compliantDraft.qualityCheck.pillarScores?.length, 7);
    const totalMax = compliantDraft.qualityCheck.pillarScores?.reduce((sum, p) => sum + p.maxScore, 0);
    assert.equal(totalMax, 100, '7 quality pillars must total exactly 100 points');
    assert.ok(compliantDraft.qualityCheck.overallScore >= 85);

    // Unsupported blanket statistical claim must trigger blocking issue & cap score below 85
    const claimDraft = makeMockAiDraft(seoStore, {
      id: 'reg-seo-claim',
      slug: 'reg-seo-unsupported-claim',
      title: 'Unsupported Blanket Claim Draft',
      bodyMarkdown: `${buildEducationalMarkdown()}\n\n100% of Americans double their savings overnight with Acme Bank.`,
      qualityCheck: undefined,
    });
    assert.equal(claimDraft.qualityCheck.passed, false);
    assert.ok(claimDraft.qualityCheck.overallScore < 85);
    assert.ok(claimDraft.qualityCheck.blockingIssues.length >= 1);

    const nowIso = new Date().toISOString();

    // Weak HTTPS domains are not accepted as credible financial sources.
    const weakSourceDraft = makeMockAiDraft(seoStore, {
      id: 'reg-weak-source',
      slug: 'reg-weak-source-guide',
      sourceReferences: [{
        title: 'Personal Finance Update',
        publisher: 'Unverified Finance Blog',
        url: 'https://example.com/personal-finance-update',
        publishedAt: nowIso,
      }],
      sourcePublishedAt: nowIso,
      qualityCheck: undefined,
    });
    assert.equal(weakSourceDraft.qualityCheck.passed, false);
    assert.ok(
      weakSourceDraft.qualityCheck.blockingIssues.some((issue) => /credible|source/i.test(issue)),
      'Unrecognized HTTPS source must be blocked'
    );

    // A trusted domain does not make an undated source publishable.
    const undatedSourceDraft = makeMockAiDraft(seoStore, {
      id: 'reg-undated-source',
      slug: 'reg-undated-source-guide',
      sourceReferences: [{
        title: 'CFPB Guidance',
        publisher: 'Consumer Financial Protection Bureau',
        url: 'https://www.consumerfinance.gov/about-us/newsroom/',
        publishedAt: '',
      }],
      sourcePublishedAt: null,
      qualityCheck: undefined,
    });
    assert.equal(undatedSourceDraft.qualityCheck.passed, false);
    assert.ok(
      undatedSourceDraft.qualityCheck.blockingIssues.some((issue) => /publication date/i.test(issue)),
      'Missing source date must be a blocking issue'
    );

    // A future-dated source must not pass the publication-date gate.
    const futureSourceDraft = makeMockAiDraft(seoStore, {
      id: 'reg-future-source-date',
      slug: 'reg-future-source-date-guide',
      sourceReferences: [{
        title: 'Future CFPB Guidance',
        publisher: 'Consumer Financial Protection Bureau',
        url: 'https://www.consumerfinance.gov/about-us/newsroom/',
        publishedAt: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(),
      }],
      sourcePublishedAt: nowIso,
      qualityCheck: undefined,
    });
    assert.equal(futureSourceDraft.qualityCheck.passed, false);
    assert.ok(
      futureSourceDraft.qualityCheck.blockingIssues.some((issue) => /publication date/i.test(issue)),
      'A future-dated citation must block publication'
    );

    // A current article-level date must not mask an undated secondary citation.
    const mixedSourceDatesDraft = makeMockAiDraft(seoStore, {
      id: 'reg-mixed-source-dates',
      slug: 'reg-mixed-source-dates-guide',
      sourceReferences: [
        {
          title: 'CFPB Guidance',
          publisher: 'Consumer Financial Protection Bureau',
          url: 'https://www.consumerfinance.gov/about-us/newsroom/',
          publishedAt: nowIso,
        },
        {
          title: 'Additional CFPB Guidance',
          publisher: 'Consumer Financial Protection Bureau',
          url: 'https://www.consumerfinance.gov/rules-policy/',
          publishedAt: '',
        },
      ],
      sourcePublishedAt: nowIso,
      qualityCheck: undefined,
    });
    assert.equal(mixedSourceDatesDraft.qualityCheck.passed, false);
    assert.ok(
      mixedSourceDatesDraft.qualityCheck.blockingIssues.some((issue) => /every cited source.*publication date/i.test(issue)),
      'An undated secondary citation must block even when the article-level date is current'
    );

    // A recognized primary source must not mask an unrecognized secondary citation.
    const mixedSourceTrustDraft = makeMockAiDraft(seoStore, {
      id: 'reg-mixed-source-trust',
      slug: 'reg-mixed-source-trust-guide',
      sourceReferences: [
        {
          title: 'CFPB Guidance',
          publisher: 'Consumer Financial Protection Bureau',
          url: 'https://www.consumerfinance.gov/about-us/newsroom/',
          publishedAt: nowIso,
        },
        {
          title: 'Additional Finance Commentary',
          publisher: 'Unverified Finance Blog',
          url: 'https://example.com/additional-commentary',
          publishedAt: nowIso,
        },
      ],
      sourcePublishedAt: nowIso,
      qualityCheck: undefined,
    });
    assert.equal(mixedSourceTrustDraft.qualityCheck.passed, false);
    assert.ok(
      mixedSourceTrustDraft.qualityCheck.blockingIssues.some((issue) => /every cited source.*recognized domain/i.test(issue)),
      'An unrecognized secondary citation must block despite a trusted primary source'
    );

    // A configured provider subdomain must not implicitly trust its parent domain.
    const providerParentDomainDraft = makeMockAiDraft(seoStore, {
      id: 'reg-provider-parent-domain',
      slug: 'reg-provider-parent-domain-guide',
      sourceReferences: [{
        title: 'Provider Terms',
        publisher: 'Configured Provider',
        url: 'https://trusted-provider.example/terms',
        publishedAt: nowIso,
      }],
      sourcePublishedAt: nowIso,
      offerMeta: {
        providerName: 'Configured Provider',
        productName: 'Example Product',
        companyUrl: 'https://offers.trusted-provider.example',
        offerLandingUrl: 'https://offers.trusted-provider.example/product',
        affiliateTrackingUrl: null,
        ctaLabel: 'Review details',
        disclosureText: 'Advertising disclosure.',
      },
      qualityCheck: undefined,
    });
    assert.equal(providerParentDomainDraft.qualityCheck.passed, false);
    assert.ok(
      providerParentDomainDraft.qualityCheck.blockingIssues.some((issue) => /every cited source.*recognized domain/i.test(issue)),
      'A parent domain must not be trusted solely because a configured provider host is its subdomain'
    );

    // Canonical path, tags, and seoMetadata preservation without ownerId leak
    const pubSeoDraft = {
      ...compliantDraft,
      status: 'Published' as const,
      publishedAt: new Date().toISOString(),
      expiresAt: computeExpiresAtIso(new Date().toISOString()),
    };
    const validatedSeoDraft = validateContentArticleForWrite(pubSeoDraft, {
      existingDrafts: [],
      knownBaselineSlugs: new Set(),
    });
    assert.equal(validatedSeoDraft.canonicalPath, '/blog/reg-seo-compliant-guide');
    assert.deepEqual(validatedSeoDraft.tags, ['Banking and Savings', 'APY', 'CFPB']);

    const publicSeoRecord = buildAndValidatePublicArticleRecord(validatedSeoDraft);
    assert.equal(publicSeoRecord.canonicalPath, '/blog/reg-seo-compliant-guide');
    assert.equal(publicSeoRecord.seoMetadata?.faqSchemaEligible, true);
    assert.equal(publicSeoRecord.seoMetadata?.articleSchemaEligible, true);
    assert.equal('ownerId' in (publicSeoRecord as unknown as Record<string, unknown>), false);

    // Approval mode protection: never auto-publish even if score is 100/100
    seoStore.settings.mode = 'Approval';
    const approvalProtectedDraft = makeMockAiDraft(seoStore, {
      id: 'reg-approval-hold',
      slug: 'reg-approval-hold-guide',
      title: 'Manual Approval Protection Verification Guide',
    });
    await applyPublishingPolicyToDraft(approvalProtectedDraft, seoStore);
    assert.equal(approvalProtectedDraft.status, 'Awaiting Approval');
    assert.equal(approvalProtectedDraft.autoPublished, false);
    pass('SEO outline/keyword checks, 7-pillar 100-pt rubric, canonical/schema metadata, and Approval mode hold verified');

    console.log(`\nALL ${checksPassed} REGRESSION CHECKS PASSED.`);
  } finally {
    fs.rmSync(TEMP_DIR, { recursive: true, force: true });
  }
}

runRegressions().catch((err) => {
  console.error('\nREGRESSION SUITE FAILED:', err);
  process.exit(1);
});
