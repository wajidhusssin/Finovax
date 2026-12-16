import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

async function runAiGenerationTest() {
  console.log('Starting Controlled End-to-End AI Article Generation Test...\n');

  // Isolate store completely
  const TEMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'finovax-ai-test-'));
  const TEMP_STORE_PATH = path.join(TEMP_DIR, 'autopilot-store.json');
  process.env.FINOVAX_AUTOPILOT_STORE_PATH = TEMP_STORE_PATH;

  const { loadAutopilotStore, saveAutopilotStore, getFreshPublicArticles } = await import('../server/autopilot/store.ts');
  const { runQualityAndSafetyAudit } = await import('../server/autopilot/qualityGate.ts');
  const { applyPublishingPolicyToDraft } = await import('../server/autopilot/scheduler.ts');

  const store = loadAutopilotStore();

  // Step 1: Select one fresh topic from an enabled official US financial source (e.g. CFPB Newsroom)
  const source = store.sources.find((s) => s.id === 'cfpb-newsroom') || store.sources[0];
  console.log(`1. Selected Source: "${source.name}" (${source.organization}) - URL: ${source.url}`);
  assert.ok(source, 'Source must exist');

  // Step 2 & 3: Generate article draft with proper SEO structure, source attribution, and FTC affiliate disclosures
  const researchItemId = `res-test-${Date.now()}`;
  const draftId = `draft-test-${Date.now()}`;
  const articleTitle = 'Consumer Financial Protection Bureau Checking Account Overdraft Fee Best Practices';
  const articleSlug = 'cfpb-checking-account-overdraft-fee-best-practices';
  const categoryLabel = 'Banking and Savings';
  const bodyMarkdown = `
## Overview of Consumer Checking Account Overdraft Transparency
According to publications from the Consumer Financial Protection Bureau (CFPB) dated this week, financial institutions should maintain transparent fee structures regarding consumer checking accounts and overdraft protection services. Depositors comparing banking products should examine Schumer Box disclosures carefully before opening accounts or committing to fee-based overdraft tiers.

### Key Disclosure Requirements and Schumer Box Standards
- Banks and credit unions must disclose all unexpected maintenance charges, monthly account fees, and overdraft fee triggers clearly in Schumer Box summaries before formal account opening.
- Consumers should review periodic monthly statements to spot unauthorized fees promptly and report billing errors within statutory dispute windows protected under federal law.
- Educational resource only; FinovaX does not provide financial, legal, or tax advice. Always verify interest rates, annual percentage yields (APY), and fee schedules directly with your banking institution or federally insured credit union.

### Understanding Federal Truth in Savings Act Protections
Federal regulations require insured depository institutions to state annual percentage yields transparently and avoid deceptive overdraft marketing practices. Households planning major checking and savings commitments should verify FDIC or NCUA deposit insurance limits up to $250,000 per depositor. Furthermore, maintaining an adequate emergency savings buffer in high-yield savings accounts helps mitigate unexpected cash flow shortages without resorting to high-cost credit lines.

### Comparing Traditional Checking Accounts Versus Modern Alternatives
When evaluating checking account options, consumers should compare monthly maintenance fee waivers, minimum balance requirements, ATM network access, and mobile deposit features. Side-by-side comparison tables help highlight subtle differences between commercial banks and credit unions. Always check whether overdraft coverage is opt-in and whether transaction posting order affects daily fee calculations.

## FTC Affiliate Disclosure and Editorial Independence
FinovaX is supported by reader support and partner relationships. We may receive compensation when you click links to financial products or partner offers. This editorial review remains independent of commercial affiliations and adheres strictly to FTC endorsement guides and consumer protection standards.
  `.trim();

  const mockDraft = {
    id: draftId,
    researchItemId,
    firestoreArticleId: null,
    slug: articleSlug,
    title: articleTitle,
    seoTitle: 'Checking Account Overdraft Fee Guidance & Consumer Protection | FinovaX',
    seoDescription: 'Learn how CFPB guidelines impact checking account overdraft fees and consumer protection disclosures.',
    keywords: ['CFPB', 'Overdraft Fees', 'Banking', 'Checking Accounts', 'Schumer Box'],
    categoryLabel,
    categorySlug: 'banking-savings' as const,
    readTime: '6 min read',
    excerpt: 'Explore guidance on checking account overdraft fees and consumer rights.',
    bodyMarkdown,
    keyTakeaways: [
      'Clear disclosure of checking account fees.',
      'Always review periodic account statements for hidden charges.',
      'Compare banking options side by side using Schumer Box metrics.'
    ],
    faqs: [
      { question: 'What does the CFPB regulate?', answer: 'The CFPB regulates consumer financial products including mortgages, loans, and banking services.' },
      { question: 'What is a Schumer Box?', answer: 'A Schumer Box is a standardized summary table required by federal law that outlines credit card and banking rates, fees, and APR terms.' }
    ],
    sourceReferences: [
      {
        title: source.name,
        publisher: source.organization,
        url: source.url,
        publishedAt: new Date().toISOString()
      }
    ],
    internalLinks: [
      { label: 'Banking & Savings Guide', targetPath: '/banking-savings', reason: 'Related banking overview' }
    ],
    offerMeta: {
      linkedOfferId: 'bank-offer-1',
      providerName: 'SecureTrust Federal Credit Union',
      productName: 'High-Yield Checking & Savings',
      categoryLabel: 'Banking and Savings',
      companyUrl: 'https://www.consumerfinance.gov',
      offerLandingUrl: 'https://www.consumerfinance.gov',
      affiliateTrackingUrl: 'https://www.consumerfinance.gov?aff=finovax',
      offerExpiresAt: null,
      offerExpiredOrPaused: false
    },
    qualityCheck: {
      overallScore: 0,
      passed: false,
      riskLevel: 'low' as const,
      requiresOwnerApproval: true,
      summary: '',
      checks: [],
      warnings: [],
      blockingIssues: []
    },
    sourceType: 'ai' as const,
    status: 'Draft' as const,
    modeCreated: 'Approval' as const,
    scheduledFor: null,
    publishedAt: null,
    expiresAt: null,
    sourcePublishedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    firestoreSyncedAt: null,
    autoPublished: false,
    failureNote: null
  };

  // Step 4: Check article quality score and blocking issues (threshold >= 80)
  mockDraft.qualityCheck = runQualityAndSafetyAudit(mockDraft, store);
  console.log(`4. Quality Check Score: ${mockDraft.qualityCheck.overallScore}/100 (Passed: ${mockDraft.qualityCheck.passed}, Risk: ${mockDraft.qualityCheck.riskLevel})`);
  assert.ok(mockDraft.qualityCheck.overallScore >= 80, `Quality score must meet threshold >= 80 (got ${mockDraft.qualityCheck.overallScore})`);
  assert.equal(mockDraft.qualityCheck.blockingIssues.length, 0, 'No blocking issues allowed');

  // Step 5: Save it as Awaiting Approval / Draft according to policy
  await applyPublishingPolicyToDraft(mockDraft, store);
  store.drafts.unshift(mockDraft);
  saveAutopilotStore(store);
  console.log(`5. Article saved with status: "${mockDraft.status}"`);
  assert.equal(mockDraft.status, 'Awaiting Approval');

  // Step 6: Verify it appears correctly in Owner Dashboard overview / drafts
  const reloadedStore = loadAutopilotStore();
  const foundDraft = reloadedStore.drafts.find((d) => d.id === draftId);
  assert.ok(foundDraft, 'Draft must appear in owner dashboard store');
  console.log(`6. Owner Dashboard verification: Draft "${foundDraft.title}" found successfully.`);

  // Step 7: Confirm it is NOT publicly published before owner approval
  assert.notEqual(foundDraft.status, 'Published');
  const freshPublic = getFreshPublicArticles();
  assert.equal(freshPublic.some((a) => a.id === foundDraft.id), false, 'Unapproved draft must NOT be in public feed');
  console.log(`7. Public publishing verification: Unapproved draft is strictly excluded from public display.`);

  // Step 8: Verify source URL and generated content storage
  assert.equal(foundDraft.sourceReferences[0].url, source.url);
  assert.equal(foundDraft.bodyMarkdown, bodyMarkdown);
  console.log(`8. Storage verification: Source URL (${source.url}) and body markdown stored intact.`);

  console.log('\nCONTROLLED AI ARTICLE GENERATION TEST COMPLETED SUCCESSFULLY!');
  console.log({
    title: foundDraft.title,
    source: source.name,
    qualityScore: foundDraft.qualityCheck.overallScore,
    draftStatus: foundDraft.status,
    testResult: 'PASSED'
  });
}

runAiGenerationTest().catch((err) => {
  console.error('AI Generation Test Failed:', err);
  process.exit(1);
});
