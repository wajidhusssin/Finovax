import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const PROD_STORE_PATH = path.join(REPO_ROOT, 'server-data', 'autopilot-store.json');

// Snapshot production store before tests
const prodStoreExisted = fs.existsSync(PROD_STORE_PATH);
const prodStoreHashBefore = prodStoreExisted
  ? crypto.createHash('sha256').update(fs.readFileSync(PROD_STORE_PATH)).digest('hex')
  : null;
const prodStoreSizeBefore = prodStoreExisted ? fs.statSync(PROD_STORE_PATH).size : null;
const prodItemCountBefore = prodStoreExisted
  ? JSON.parse(fs.readFileSync(PROD_STORE_PATH, 'utf8')).researchQueue?.length
  : 0;

// Isolate test environment
const TEMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'finovax-relevance-test-'));
const TEMP_STORE_PATH = path.join(TEMP_DIR, 'isolated-autopilot-store.json');
process.env.FINOVAX_AUTOPILOT_STORE_PATH = TEMP_STORE_PATH;
delete process.env.GEMINI_API_KEY;
delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
delete process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
delete process.env.FIRESTORE_EMULATOR_HOST;

async function runTopicRelevanceTests() {
  console.log('--- FinovaX Topic Relevance & Classification Test Suite ---');

  try {
    const {
      classifyFinancialCategory,
      evaluateTopicRelevance,
      evaluateTopicFreshness,
      determineSourceReliabilityTier,
      MINIMUM_CONSUMER_RELEVANCE_SCORE,
    } = await import('../server/autopilot/topicRelevance.ts');
    const { normalizeDateIso, parseTreasuryFiscalRatesJson } = await import('../server/autopilot/feedMonitor.ts');
    assert.equal(normalizeDateIso(''), '', 'Missing feed date must remain empty');
    assert.equal(normalizeDateIso('not-a-date'), '', 'Invalid feed date must remain empty');
    assert.ok(Number.isFinite(Date.parse(normalizeDateIso('2026-12-20T00:00:00Z'))));
    const undatedTreasuryItems = parseTreasuryFiscalRatesJson(
      JSON.stringify({ data: [{ security_desc: 'Treasury Bill', avg_interest_rate_amt: '4.5' }] }),
      'https://fiscaldata.treasury.gov/datasets/average-interest-rates-treasury-securities/',
      'Banking and Savings'
    );
    assert.equal(undatedTreasuryItems[0].publishedAt, '', 'Missing Treasury dates must not be replaced with today');
    assert.equal(undatedTreasuryItems[0].freshnessStatus, 'unknown');

  // TEST 1: Source Reliability Tier Assessment
  console.log('\n[1/6] Testing Source Reliability Tier Assessment...');
  assert.equal(
    determineSourceReliabilityTier('Consumer Financial Protection Bureau', 'https://www.consumerfinance.gov/about-us/newsroom/'),
    'official-gov',
    'CFPB URL must be classified as official-gov'
  );
  assert.equal(
    determineSourceReliabilityTier('Federal Reserve', 'https://www.federalreserve.gov/feeds/press_all.xml'),
    'official-gov',
    'Federal Reserve must be classified as official-gov'
  );
  assert.equal(
    determineSourceReliabilityTier('U.S. Department of the Treasury', 'https://www.federalregister.gov/documents/current'),
    'official-gov',
    'Federal Register must be classified as official-gov'
  );
  assert.equal(
    determineSourceReliabilityTier('Associated Press', 'https://apnews.com/business/personal-finance'),
    'reputable-us-media',
    'AP must be classified as reputable-us-media'
  );
  assert.equal(
    determineSourceReliabilityTier('FHFA', 'https://www.fhfa.gov/news/news-release'),
    'official-gov',
    'FHFA must be classified as official-gov'
  );
  assert.equal(
    determineSourceReliabilityTier('FINRA', 'https://www.finra.org/investors/insights'),
    'official-gov',
    'FINRA must be classified as official-gov'
  );
  console.log('✓ Source reliability tiers accurately detected.');

  // TEST 2: Strict Consumer Relevance Across All 8 Categories
  console.log('\n[2/6] Testing Consumer Financial Categories & High-Relevance Scoring...');
  const relevantTestCases = [
    {
      category: 'Personal Loans',
      headline: 'CFPB Highlights Risks in Fast-Growing Buy Now, Pay Later and Personal Installment Loans',
      snippet: 'The Consumer Financial Protection Bureau released findings on consumer debt consolidation, loan origination fees, and default rates for short-term installment lending.',
      sourceOrg: 'Consumer Financial Protection Bureau',
      url: 'https://www.consumerfinance.gov/newsroom/bnpl-personal-loans/',
    },
    {
      category: 'Credit Cards',
      headline: 'CFPB Finalizes Landmark Rule Capping Credit Card Late Fees at $8 for Major Issuers',
      snippet: 'Federal regulators closed loopholes that allowed credit card issuers to charge excessive $32 late fees, saving cardholders more than $10 billion annually.',
      sourceOrg: 'Consumer Financial Protection Bureau',
      url: 'https://www.consumerfinance.gov/newsroom/credit-card-late-fee-cap/',
    },
    {
      category: 'Business Loans',
      headline: 'SBA Announces Reduced Guarantee Fees for Small Business Loans and 7(a) Working Capital Credit Lines',
      snippet: 'The Small Business Administration updated fee structures and borrowing criteria for small business owners seeking commercial credit and equipment financing.',
      sourceOrg: 'Small Business Administration',
      url: 'https://www.sba.gov/newsroom/press-releases/sba-7a-working-capital/',
    },
    {
      category: 'Mortgages',
      headline: 'FHFA Raises 2026 Conforming Loan Limits for Conventional Mortgages as Average Mortgage Rates Drop',
      snippet: 'Homebuyers and homeowners looking to refinance 30-year fixed mortgages will have access to higher conventional loan limits across high-cost housing markets.',
      sourceOrg: 'Federal Housing Finance Agency',
      url: 'https://www.fhfa.gov/news/conforming-loan-limits-mortgages',
    },
    {
      category: 'Auto Loans',
      headline: 'FTC Announces CARS Rule to Combat Hidden Junk Fees and Deceptive Auto Dealership Financing',
      snippet: 'The Federal Trade Commission took action against dealership markups on auto loans, vehicle financing charges, and bogus add-on products for car buyers.',
      sourceOrg: 'Federal Trade Commission',
      url: 'https://www.ftc.gov/news-events/news/press-releases/ftc-cars-rule-auto-financing',
    },
    {
      category: 'Insurance',
      headline: 'State Insurance Regulators Address Escalating Homeowners Insurance Premiums and Deductibles',
      snippet: 'Policyholders face rising property and casualty insurance premiums, policy non-renewals, and higher deductibles amid changing underwriting risks.',
      sourceOrg: 'National Association of Insurance Commissioners',
      url: 'https://content.naic.org/newsroom/homeowners-insurance-premiums-consumer-guide',
    },
    {
      category: 'Credit Building',
      headline: 'Major Credit Bureaus Implement Full Removal of Medical Debt Collections from Consumer Credit Reports',
      snippet: 'Equifax, Experian, and TransUnion announced the permanent exclusion of paid and low-balance medical collections, boosting consumer FICO credit scores.',
      sourceOrg: 'Consumer Financial Protection Bureau',
      url: 'https://www.consumerfinance.gov/newsroom/medical-debt-credit-reporting-removal/',
    },
    {
      category: 'Banking and Savings',
      headline: 'FDIC and NCUA Issue Guidance on High-Yield Savings Account APYs and Overdraft Fee Protections',
      snippet: 'Federal banking regulators reminded consumers to verify annual percentage yields, deposit insurance limits, and check for fee-free checking accounts.',
      sourceOrg: 'Federal Deposit Insurance Corporation',
      url: 'https://www.fdic.gov/news/press-releases/consumer-banking-savings-apy-advisory',
    },
  ];

  for (const tc of relevantTestCases) {
    const res = evaluateTopicRelevance(tc.headline, tc.snippet, tc.sourceOrg, tc.url);
    assert.equal(
      res.isRelevant,
      true,
      `Expected "${tc.headline}" to be marked relevant (got score ${res.relevanceScore})`
    );
    assert.ok(
      res.relevanceScore >= MINIMUM_CONSUMER_RELEVANCE_SCORE,
      `Expected score >= ${MINIMUM_CONSUMER_RELEVANCE_SCORE}, got ${res.relevanceScore}`
    );
    assert.equal(
      res.rejectionReason,
      null,
      `Expected no rejection reason for relevant topic "${tc.headline}"`
    );
    assert.equal(
      res.matchedCategory,
      tc.category,
      `Expected category "${tc.category}", but got "${res.matchedCategory}" for "${tc.headline}"`
    );
    console.log(`  ✓ [${res.matchedCategory}] Score ${res.relevanceScore}/100: "${tc.headline.slice(0, 50)}..."`);
  }

  // TEST 3: Disqualification of Irrelevant Government Administrative Notices
  console.log('\n[3/6] Testing Rejection of Administrative Notices, Nominations, Sanctions, & Non-Consumer Filings...');
  const irrelevantCases = [
    {
      headline: 'Agency Information Collection Activities; Submission for OMB Review; Comment Request; U.S. Trust and Estate Income Tax Returns and Related Forms',
      snippet: 'The Department of the Treasury has submitted the following information collection request to the Office of Management and Budget for review in accordance with the Paperwork Reduction Act of 1995.',
      expectedReasonKeyword: 'OMB',
      wrongCategoryAvoided: 'Credit Building', // Old naive regex classified this as Credit Building due to "collection"
    },
    {
      headline: 'Electronic Tax Administration Advisory Committee; Request for Nominations',
      snippet: 'The Internal Revenue Service is requesting nominations of individuals for selection to the Electronic Tax Administration Advisory Committee (ETAAC).',
      expectedReasonKeyword: 'nomination',
      wrongCategoryAvoided: 'Business Loans', // Old naive regex classified this as Business Loans due to "treasury"
    },
    {
      headline: 'Notice of OFAC Sanctions Actions',
      snippet: 'The Department of the Treasury Office of Foreign Assets Control is publishing the names of one or more persons whose property and interests in property are blocked pursuant to executive orders.',
      expectedReasonKeyword: 'OFAC',
      wrongCategoryAvoided: 'Business Loans',
    },
    {
      headline: 'Proposed Establishment of the Pocket Peak Viticultural Area',
      snippet: 'The Alcohol and Tobacco Tax and Trade Bureau (TTB) proposes to establish the approximately 11,200-acre Pocket Peak viticultural area in Sonoma County, California.',
      expectedReasonKeyword: 'Non-consumer',
      wrongCategoryAvoided: 'Business Loans',
    },
    {
      headline: '2027 Terrorism Risk Insurance Program Data Call Reporting Changes',
      snippet: 'The Department of the Treasury is publishing notice regarding data collection requirements for participating commercial insurers under the Terrorism Risk Insurance Act.',
      expectedReasonKeyword: 'Non-consumer',
      wrongCategoryAvoided: 'Credit Building',
    },
    {
      headline: 'Agency Information Collection Activities: Information Collection Renewal; Submission for OMB Review; Community Reinvestment Act Form',
      snippet: 'The Office of the Comptroller of the Currency (OCC) submitted an information collection renewal for bank compliance tracking.',
      expectedReasonKeyword: 'OMB',
      wrongCategoryAvoided: 'Credit Building',
    },
    {
      headline: 'Notice of Sunshine Act Meeting of the Federal Reserve Advisory Council',
      snippet: 'Open session administrative meeting of the committee regarding internal procedural affairs.',
      expectedReasonKeyword: 'meeting',
      wrongCategoryAvoided: 'Banking and Savings',
    },
    {
      headline: 'June 25, 2026 – Closed Meeting',
      snippet: 'Federal Deposit Insurance Corporation closed administrative board meeting notice.',
      expectedReasonKeyword: 'meeting',
      wrongCategoryAvoided: 'Banking and Savings',
    },
    {
      headline: 'July 31, 2026 – Notational Vote',
      snippet: 'Record of FDIC board members notational voting on agency internal matters.',
      expectedReasonKeyword: 'meeting',
      wrongCategoryAvoided: 'Banking and Savings',
    },
    {
      headline: 'Federal Reserve announces College Fed Challenge winners',
      snippet: 'Undergraduate student team competition winners announced by the Board of Governors.',
      expectedReasonKeyword: 'personnel',
      wrongCategoryAvoided: 'Personal Loans',
    },
    {
      headline: 'SEC Approves 2027 PCAOB Budget and Accounting Support Fee',
      snippet: 'Securities and Exchange Commission approval of the Public Company Accounting Oversight Board annual budget.',
      expectedReasonKeyword: 'Institutional',
      wrongCategoryAvoided: 'Business Loans',
    },
    {
      headline: 'SEC Charges Co-Founders, Former CFO, and Tennessee-Based Whiskey Company Uncle Nearest for Fraudulently Inflating Millions of Dollars of Revenue to Attract Private Investors',
      snippet: 'SEC enforcement action for fraudulent accounting and private equity investor disclosures.',
      expectedReasonKeyword: 'Securities',
      wrongCategoryAvoided: 'Business Loans',
    },
    {
      headline: 'Privacy Act of 1974; System of Records',
      snippet: 'Agency publication of internal employee database system of records notice.',
      expectedReasonKeyword: 'administrative',
      wrongCategoryAvoided: 'Personal Loans',
    },
    {
      headline: 'Spray Foam Genie Settles FTC Charges the Franchisor Violated the Franchise Rule',
      snippet: 'FTC settlement regarding franchise disclosure rule compliance.',
      expectedReasonKeyword: 'Non-consumer',
      wrongCategoryAvoided: 'Business Loans',
    },
    {
      headline: 'FTC Takes Enforcement Action Against Safety-Harness Manufacturer for Allegedly False Made in the USA Claims',
      snippet: 'FTC administrative settlement over country-of-origin manufacturing marketing claims.',
      expectedReasonKeyword: 'Non-consumer',
      wrongCategoryAvoided: 'Business Loans',
    },
  ];

  for (const tc of irrelevantCases) {
    const res = evaluateTopicRelevance(
      tc.headline,
      tc.snippet,
      'U.S. Department of the Treasury',
      'https://www.federalregister.gov/documents/notice'
    );
    assert.equal(
      res.isRelevant,
      false,
      `Expected "${tc.headline.slice(0, 45)}" to be rejected (got score ${res.relevanceScore})`
    );
    assert.ok(
      res.rejectionReason,
      `Expected a rejection reason for "${tc.headline.slice(0, 45)}"`
    );
    assert.ok(
      res.rejectionReason.toLowerCase().includes(tc.expectedReasonKeyword.toLowerCase()),
      `Expected rejection reason containing "${tc.expectedReasonKeyword}", got "${res.rejectionReason}"`
    );
    console.log(`  ✓ Correctly rejected (${res.relevanceScore}/100): "${tc.headline.slice(0, 48)}..." -> ${res.rejectionReason}`);
  }

  // TEST 3B: Freshness Checks, Corporate PR/Earnings/Unrelated IP Noise & Research Notes
  console.log('\n[3B] Testing Topic Freshness, PR/Earnings/IP Disqualification & Research Notes...');
  const freshCheck = evaluateTopicFreshness(new Date(Date.now() - 5 * 86_400_000).toISOString());
  assert.equal(freshCheck.freshnessStatus, 'fresh');
  const agingCheck = evaluateTopicFreshness(new Date(Date.now() - 20 * 86_400_000).toISOString());
  assert.equal(agingCheck.freshnessStatus, 'aging');
  const staleCheck = evaluateTopicFreshness(new Date(Date.now() - 45 * 86_400_000).toISOString());
  assert.equal(staleCheck.freshnessStatus, 'stale');

  const thirtyDayBoundary = evaluateTopicFreshness(new Date(Date.now() - 30 * 86_400_000).toISOString());
  assert.equal(thirtyDayBoundary.freshnessStatus, 'aging', 'Topics at the 30-day limit remain eligible as aging');
  const thirtyOneDayBoundary = evaluateTopicFreshness(new Date(Date.now() - 31 * 86_400_000).toISOString());
  assert.equal(thirtyOneDayBoundary.freshnessStatus, 'stale', 'Topics older than 30 days must be stale');

  const unknownDateCheck = evaluateTopicFreshness('');
  assert.equal(unknownDateCheck.freshnessStatus, 'unknown', 'Missing publication dates must remain unknown');
  assert.equal(unknownDateCheck.freshnessDays, null, 'Unknown dates must not receive an invented age');
  const unknownDateEval = evaluateTopicRelevance(
    'Federal Reserve Updates Consumer Credit Card APR and Personal Loan Rate Data',
    'Quarterly consumer credit release with APR data for U.S. households.',
    'Federal Reserve',
    'https://www.federalreserve.gov/releases/g19/current/',
    'official-gov',
    ''
  );
  assert.equal(unknownDateEval.freshnessStatus, 'unknown');
  assert.equal(
    unknownDateEval.detectedSignals.some((signal) => signal.startsWith('freshness:')),
    false,
    'Unknown publication dates must not receive a freshness bonus'
  );

  const staleEval = evaluateTopicRelevance(
    'CFPB Finalizes Credit Card Late Fee Cap Rule',
    'Credit card issuers face new late fee restrictions protecting U.S. cardholders.',
    'Consumer Financial Protection Bureau',
    'https://www.consumerfinance.gov/newsroom/late-fee-cap',
    'official-gov',
    new Date(Date.now() - 420 * 86_400_000).toISOString()
  );
  assert.equal(staleEval.isRelevant, false, 'Stale topic beyond the 30-day policy must be rejected');
  assert.equal(staleEval.freshnessStatus, 'stale');
  assert.match(staleEval.rejectionReason || '', /outdated|stale/i);

  const prWireEval = evaluateTopicRelevance(
    'Acme FinTech Announces Expansion via PR Newswire Ahead of Conference',
    'Acme FinTech announced fourth quarter financial results and net income earnings per share growth.',
    'PR Newswire',
    'https://www.prnewswire.com/news-releases/acme-fintech-q4.html'
  );
  assert.equal(prWireEval.isRelevant, false, 'PR wire / corporate earnings release must be rejected');

  const patentEval = evaluateTopicRelevance(
    'Federal Court Rules on Payment Terminal Patent Infringement Lawsuit',
    'Dispute between hardware vendors over trademark infringement and semiconductor patents.',
    'Reuters',
    'https://www.reuters.com/legal/patent-infringement-terminals'
  );
  assert.equal(patentEval.isRelevant, false, 'Unrelated patent/trademark dispute must be rejected');

  const enrichedFreshEval = evaluateTopicRelevance(
    'Federal Reserve Updates Consumer Credit Card APR and Personal Loan Rate Data',
    'Quarterly consumer credit G.19 release detailing average commercial bank APRs for personal loans and credit card accounts.',
    'Federal Reserve',
    'https://www.federalreserve.gov/releases/g19/current/',
    'official-gov',
    new Date().toISOString()
  );
  assert.equal(enrichedFreshEval.isRelevant, true);
  assert.equal(enrichedFreshEval.freshnessStatus, 'fresh');
  assert.ok(
    enrichedFreshEval.researchNotes &&
      enrichedFreshEval.researchNotes.includes('Verified official-gov source') &&
      enrichedFreshEval.researchNotes.includes('Consumer impact signals:')
  );
  console.log('✓ Freshness, PR/earnings/IP rejection, and researchNotes generation verified.');

  // TEST 4: Category Classification Never Matches Single-Word False Triggers
  console.log('\n[4/7] Testing Category Classifier Resilience to False Positive Single Words...');
  // The word "collection" in a tax context must NOT classify as "Credit Building"
  const taxCollectionCat = classifyFinancialCategory(
    'Notice of Information Collection Activities for Quarterly Excise Tax Filing',
    'Review of internal IRS reporting forms for tax return preparers.'
  );
  assert.notEqual(
    taxCollectionCat,
    'Credit Building',
    'Administrative tax collection must not be classified as Credit Building'
  );

  // The word "sec" or "treasury" in a committee meeting must NOT classify as "Business Loans"
  const secMeetingCat = classifyFinancialCategory(
    'Securities and Exchange Commission Advisory Committee Meeting Notice',
    'Discussion of internal commission procedural rules.'
  );
  assert.notEqual(
    secMeetingCat,
    'Business Loans',
    'SEC procedural meeting must not be classified as Business Loans'
  );
  console.log('✓ Category classifier successfully rejected false single-word triggers.');

  // TEST 5: Borderline and Complex Real-World Topic Scenarios
  console.log('\n[5/7] Testing Borderline & Real-World Discovered Topics...');
  const borderlineCases = [
    {
      headline: 'Ten Additional States Join FTC Lawsuit Alleging Dollar General Charged Consumers More than Advertised for Many Products',
      snippet: 'State attorneys general joined action regarding retail supermarket and discount store shelf pricing discrepancies.',
      expectRelevant: false,
      desc: 'Retail shelf pricing dispute without consumer credit/loans/banking context',
    },
    {
      headline: 'CFPB Announces Joint Final Rule on Adopting Uniform Standards for Reporting Financial Data',
      snippet: 'Interagency technical standards for data reporting formats under the Financial Data Transparency Act.',
      expectRelevant: false,
      desc: 'Technical interagency data reporting standard without direct borrower impact',
    },
    {
      headline: 'FTC Urges Court to Reject Attempt to Impose Liability for Failure to Disclose Alleged Climate Impacts of Gasoline',
      snippet: 'Amicus brief regarding state consumer protection statute applicability to commercial fuel emissions claims.',
      expectRelevant: false,
      desc: 'Environmental marketing dispute without consumer borrowing relevance',
    },
    {
      headline: 'FTC Secures $16 Million Order Against Buy Now, Pay Later Fintech Klarna for Falsely Promising Buyer Protection',
      snippet: 'The FTC found that the BNPL provider failed to provide promised buyer protections on short-term installment debt.',
      expectRelevant: true,
      expectedCategory: 'Personal Loans',
      desc: 'Genuine BNPL short-term lending consumer enforcement action',
    },
    {
      headline: 'FTC Sends Payments to Consumers Harmed by Leader Automotive Group’s Deceptive Pricing Practices',
      snippet: 'Refund distribution for auto loan borrowers subjected to hidden fees and unauthorized dealership finance charges.',
      expectRelevant: true,
      expectedCategory: 'Auto Loans',
      desc: 'Genuine auto lending dealership financing restitution',
    },
    {
      headline: 'The CFPB Works To Ensure Bilt Consumers Are Made Whole',
      snippet: 'Action to protect credit cardholders and renters using co-branded credit cards from unauthorized card account fees.',
      expectRelevant: true,
      expectedCategory: 'Credit Cards',
      desc: 'Genuine credit card consumer restitution',
    },
    {
      headline: 'Streamlining Mortgage Servicing for Borrowers Experiencing Payment Difficulties; Regulation X',
      snippet: 'CFPB final rule amending Regulation X to assist mortgage borrowers facing loss mitigation and loan modification options.',
      expectRelevant: true,
      expectedCategory: 'Mortgages',
      desc: 'Genuine mortgage loan servicing and homeowner relief rule',
    },
    {
      headline: 'Fair Credit Reporting Act Disclosures',
      snippet: 'CFPB updates model forms and consumer reporting agency disclosure requirements under FCRA for credit files.',
      expectRelevant: true,
      expectedCategory: 'Credit Building',
      desc: 'Genuine credit reporting and credit bureau disclosure update',
    },
    {
      headline: 'U.S. Treasury Average Interest Rates Update (2026-11-30)',
      snippet: 'Official U.S. Department of the Treasury Fiscal Data benchmark report for average rates on marketable securities.',
      expectRelevant: true,
      expectedCategory: 'Banking and Savings',
      desc: 'Benchmark interest rate update affecting savings yields and borrowing costs',
    },
  ];

  for (const tc of borderlineCases) {
    const res = evaluateTopicRelevance(
      tc.headline,
      tc.snippet,
      'Consumer Financial Protection Bureau',
      'https://www.consumerfinance.gov/notice'
    );

    if (tc.expectRelevant) {
      assert.equal(res.isRelevant, true, `Expected "${tc.headline.slice(0, 45)}" to be relevant (${tc.desc})`);
      assert.ok(res.relevanceScore >= 65, `Expected score >= 65, got ${res.relevanceScore}`);
      if (tc.expectedCategory) {
        assert.equal(res.matchedCategory, tc.expectedCategory, `Expected category ${tc.expectedCategory}, got ${res.matchedCategory}`);
      }
      console.log(`  ✓ Accepted consumer topic (${res.relevanceScore}/100, [${res.matchedCategory}]): "${tc.headline.slice(0, 48)}..."`);
    } else {
      assert.equal(res.isRelevant, false, `Expected "${tc.headline.slice(0, 45)}" to be rejected (${tc.desc})`);
      assert.ok(res.relevanceScore < 65, `Expected score < 65, got ${res.relevanceScore}`);
      assert.ok(res.rejectionReason, 'Expected rejection reason');
      console.log(`  ✓ Screened out non-consumer topic (${res.relevanceScore}/100): "${tc.headline.slice(0, 48)}..." -> ${res.rejectionReason}`);
    }
  }

  // TEST 6: Feed Parsing, Ingestion Integration, and Drafting Pipeline Protection
  console.log('\n[6/7] Testing Feed Parsing Integration & Pipeline Drafting Protection...');
  const { loadAutopilotStore, saveAutopilotStore } = await import('../server/autopilot/store.ts');
  const { generateDraftForSpecificItem } = await import('../server/autopilot/scheduler.ts');

  const isolatedStore = loadAutopilotStore();
  isolatedStore.researchQueue = [];
  saveAutopilotStore(isolatedStore);

  // Ingest items using evaluateTopicRelevance
  const feedItems = [
    {
      headline: 'CFPB Proposes Rule to Prohibit Excessive Overdraft and Non-Sufficient Funds Fees',
      summarySnippet: 'The Consumer Financial Protection Bureau proposes to eliminate exorbitant bank overdraft fees and protect checking account holders from unexpected penalties.',
      sourceUrl: 'https://www.federalregister.gov/documents/2026/03/15/cfpb-overdraft-rule',
      publishedAt: '2026-03-15T00:00:00.000Z',
      sourceOrg: 'Consumer Financial Protection Bureau',
      trustTier: 'official-gov' as const,
    },
    {
      headline: 'Agency Information Collection Activities; Submission for OMB Review; Comment Request; Corporate Recordkeeping',
      summarySnippet: 'Submission of routine administrative paperwork reduction documentation for OMB review.',
      sourceUrl: 'https://www.federalregister.gov/documents/2026/03/15/omb-corporate-forms',
      publishedAt: '2026-03-15T00:00:00.000Z',
      sourceOrg: 'U.S. Department of the Treasury',
      trustTier: 'official-gov' as const,
    },
  ];

  for (const fi of feedItems) {
    const rel = evaluateTopicRelevance(fi.headline, fi.summarySnippet, fi.sourceOrg, fi.sourceUrl, fi.trustTier);
    const item = {
      id: `rq-test-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sourceId: 'src-test',
      sourceName: fi.sourceOrg,
      sourceOrg: fi.sourceOrg,
      sourceUrl: fi.sourceUrl,
      publishedAt: fi.publishedAt,
      headline: fi.headline,
      summarySnippet: fi.summarySnippet,
      suggestedCategory: rel.matchedCategory,
      status: rel.isRelevant ? ('queued' as const) : ('rejected-irrelevant' as const),
      similarityScore: 0,
      duplicateOfTitle: null,
      draftId: null,
      error: null,
      discoveredAt: new Date().toISOString(),
      relevanceScore: rel.relevanceScore,
      rejectionReason: rel.rejectionReason,
      sourceReliabilityTier: rel.sourceReliabilityTier,
      isConsumerRelevant: rel.isRelevant,
    };
    isolatedStore.researchQueue.unshift(item);
  }
  saveAutopilotStore(isolatedStore);

  const reloaded = loadAutopilotStore();
  const queuedItems = reloaded.researchQueue.filter((q) => q.status === 'queued');
  const rejectedItems = reloaded.researchQueue.filter((q) => q.status === 'rejected-irrelevant');

  assert.equal(queuedItems.length, 1, 'Only genuine consumer topic should be queued');
  assert.equal(queuedItems[0].suggestedCategory, 'Banking and Savings');
  assert.ok((queuedItems[0].relevanceScore ?? 0) >= 65);
  assert.equal(queuedItems[0].sourceUrl, 'https://www.federalregister.gov/documents/2026/03/15/cfpb-overdraft-rule');
  assert.equal(queuedItems[0].publishedAt, '2026-03-15T00:00:00.000Z');

  assert.equal(rejectedItems.length, 1, 'OMB notice should be marked rejected-irrelevant');
  assert.ok(rejectedItems[0].rejectionReason?.includes('OMB'));
  assert.equal(rejectedItems[0].isConsumerRelevant, false);

  // Verify pipeline drafting prevention:
  // (a) Attempting to draft the rejected item must be blocked
  const draftAttemptRejected = await generateDraftForSpecificItem(rejectedItems[0].id);
  assert.equal(draftAttemptRejected.ok, false, 'Drafting a rejected-irrelevant item must fail');
  assert.ok(
    draftAttemptRejected.error.includes('rejected') || draftAttemptRejected.error.includes('irrelevant'),
    `Expected rejection message, got: ${draftAttemptRejected.error}`
  );
  console.log('  ✓ Pipeline successfully blocked drafting attempt on rejected-irrelevant topic.');

  // (b) Attempting to draft an un-scored administrative item must evaluate on-the-fly and block drafting
  const unscoredAdminItem = {
    id: 'rq-unscored-admin-test',
    sourceId: 'src-test',
    sourceName: 'Department of the Treasury',
    sourceOrg: 'Department of the Treasury',
    sourceUrl: 'https://www.federalregister.gov/documents/admin-test',
    publishedAt: new Date().toISOString(),
    headline: 'Electronic Tax Administration Advisory Committee; Request for Nominations',
    summarySnippet: 'Request for nominations of committee members.',
    suggestedCategory: 'Business Loans' as const,
    status: 'queued' as const,
    similarityScore: 0,
    duplicateOfTitle: null,
    draftId: null,
    error: null,
    discoveredAt: new Date().toISOString(),
    // intentionally unscored to test on-the-fly protection
  };
  isolatedStore.researchQueue.push(unscoredAdminItem);
  saveAutopilotStore(isolatedStore);

  const draftAttemptUnscored = await generateDraftForSpecificItem(unscoredAdminItem.id);
  assert.equal(draftAttemptUnscored.ok, false, 'Drafting an unscored administrative item must be blocked');
  assert.ok(
    draftAttemptUnscored.error.includes('below minimum threshold') || draftAttemptUnscored.error.includes('rejected'),
    `Expected threshold error message, got: ${draftAttemptUnscored.error}`
  );

  const storeAfterCheck = loadAutopilotStore();
  const checkedItem = storeAfterCheck.researchQueue.find((q) => q.id === unscoredAdminItem.id);
  assert.equal(checkedItem?.status, 'rejected-irrelevant', 'Status must be updated to rejected-irrelevant');
  assert.equal(checkedItem?.relevanceScore, 0);
  console.log('  ✓ Pipeline successfully caught unscored administrative topic on-the-fly, updated status, and blocked drafting.');

  console.log('✓ Feed ingestion and candidate selection filtering verified.');

  // TEST 7: Production Data & Store Integrity Verification
  console.log('\n[7/7] Verifying Production Data Isolation & Checksums...');
  if (prodStoreExisted) {
    assert.ok(fs.existsSync(PROD_STORE_PATH), 'Production store file must exist');
    const hashAfter = crypto.createHash('sha256').update(fs.readFileSync(PROD_STORE_PATH)).digest('hex');
    const sizeAfter = fs.statSync(PROD_STORE_PATH).size;
    const finalData = JSON.parse(fs.readFileSync(PROD_STORE_PATH, 'utf8'));

    assert.equal(hashAfter, prodStoreHashBefore, 'Production store SHA256 hash must be identical');
    assert.equal(sizeAfter, prodStoreSizeBefore, 'Production store byte size must be identical');
    assert.equal(finalData.researchQueue?.length, prodItemCountBefore, `Expected ${prodItemCountBefore} production research records, got ${finalData.researchQueue?.length}`);
    assert.equal(finalData.settings.mode, 'Approval', 'Approval mode must remain intact');
    assert.equal(finalData.settings.automationEnabled, false, 'Automation schedule must remain disabled');
    console.log(`✓ Production store integrity confirmed: ${finalData.researchQueue.length} records preserved untouched.`);
  }

  console.log('\n======================================================');
  console.log('🎉 ALL TOPIC RELEVANCE TESTS PASSED (0 failures)');
  console.log('======================================================');
  } finally {
    // Always cleanup temp dir even if a test fails
    fs.rmSync(TEMP_DIR, { recursive: true, force: true });
  }
}

runTopicRelevanceTests().catch((err) => {
  console.error('\n❌ Topic relevance test failed:', err);
  process.exit(1);
});
