import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

async function runAiImprovementAudit() {
  console.log('Starting AI Article Generation & Quality Scoring Improvement Audit...\n');

  // Isolate store
  const TEMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'finovax-ai-improve-'));
  const TEMP_STORE_PATH = path.join(TEMP_DIR, 'autopilot-store.json');
  process.env.FINOVAX_AUTOPILOT_STORE_PATH = TEMP_STORE_PATH;

  const { loadAutopilotStore, saveAutopilotStore } = await import('../server/autopilot/store.ts');
  const { runQualityAndSafetyAudit } = await import('../server/autopilot/qualityGate.ts');

  const store = loadAutopilotStore();

  const auditDraft = {
    id: 'draft-improve-audit-1',
    researchItemId: 'res-improve-1',
    firestoreArticleId: null,
    slug: 'cfpb-overdraft-fee-transparency-consumer-guide',
    title: 'Consumer Financial Protection Bureau Checking Account Overdraft Fee Transparency Guide',
    seoTitle: 'CFPB Overdraft Fee Guidance & Consumer Protection | FinovaX',
    seoDescription: 'Explore CFPB guidelines on checking account overdraft fees, Schumer Box disclosures, and consumer rights under federal law.',
    keywords: ['CFPB', 'Overdraft Fees', 'Banking', 'Checking Accounts', 'Schumer Box'],
    categoryLabel: 'Banking and Savings' as const,
    categorySlug: 'banking-savings' as const,
    readTime: '7 min read',
    excerpt: 'Comprehensive consumer guide on CFPB regulations governing checking account overdraft fees and transparent consumer banking disclosures.',
    bodyMarkdown: `
## Overview of CFPB Overdraft Guidance and Consumer Rights
According to official publications from the Consumer Financial Protection Bureau (CFPB) dated this week, financial institutions must maintain transparent fee structures regarding consumer checking accounts and overdraft protection services. Depositors comparing banking products should examine Schumer Box disclosures carefully before opening accounts or committing to fee-based overdraft tiers.

### Key Disclosure Requirements and Schumer Box Standards
- Banks and credit unions must disclose all unexpected maintenance charges, monthly account fees, and overdraft fee triggers clearly in Schumer Box summaries before formal account opening.
- Consumers should review periodic monthly statements to spot unauthorized fees promptly and report billing errors within statutory dispute windows protected under federal law.
- Educational resource only; FinovaX does not provide financial, legal, or tax advice. Always verify interest rates, annual percentage yields (APY), and fee schedules directly with your banking institution or federally insured credit union.

### Understanding Federal Truth in Savings Act Protections
Federal regulations require insured depository institutions to state annual percentage yields transparently and avoid deceptive overdraft marketing practices. Households planning major checking and savings commitments should verify FDIC or NCUA deposit insurance limits up to $250,000 per depositor. Furthermore, maintaining an adequate emergency savings buffer in high-yield savings accounts helps mitigate unexpected cash flow shortages without resorting to high-cost credit lines.

### Comparing Traditional Checking Accounts Versus Modern Alternatives
When evaluating checking account options, consumers should compare monthly maintenance fee waivers, minimum balance requirements, ATM network access, and mobile deposit features. Side-by-side comparison tables help highlight subtle differences between commercial banks and credit unions. Always check whether overdraft coverage is opt-in and whether transaction posting order affects daily fee calculations.

### Additional Consumer Guidance and Best Practices
To protect household liquidity, account holders should set up low-balance alerts, opt out of discretionary overdraft coverage if fee-free alternatives exist, and monitor three-bureau credit reports regularly. Understanding statutory rights under federal banking regulations empowers consumers to avoid unexpected bank charges and maintain sound financial health across all checking and savings accounts.

## FTC Affiliate Disclosure and Editorial Independence
FinovaX is supported by reader support and partner relationships. We may receive compensation when you click links to financial products or partner offers. This editorial review remains independent of commercial affiliations and adheres strictly to FTC endorsement guides and consumer protection standards.
    `.trim(),
    keyTakeaways: [
      'CFPB mandates clear disclosure of checking account fees.',
      'Always review periodic account statements for hidden charges.',
      'Compare banking options side by side using Schumer Box metrics.'
    ],
    faqs: [
      { question: 'What does the CFPB regulate?', answer: 'The CFPB regulates consumer financial products including mortgages, loans, and banking services.' },
      { question: 'What is a Schumer Box?', answer: 'A Schumer Box is a standardized summary table required by federal law that outlines credit card and banking rates, fees, and APR terms.' }
    ],
    sourceReferences: [
      {
        title: 'CFPB Newsroom Feed',
        publisher: 'Consumer Financial Protection Bureau (CFPB)',
        url: 'https://www.consumerfinance.gov/about-us/newsroom/feed/',
        publishedAt: new Date().toISOString()
      }
    ],
    internalLinks: [],
    offerMeta: null,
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
    status: 'Awaiting Approval' as const,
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

  auditDraft.qualityCheck = runQualityAndSafetyAudit(auditDraft, store);
  console.log(`Quality Score Result: ${auditDraft.qualityCheck.overallScore}/100 (Passed: ${auditDraft.qualityCheck.passed})`);

  assert.ok(
    auditDraft.qualityCheck.overallScore >= 85,
    `Enhanced draft must naturally score >= 85/100 (scored ${auditDraft.qualityCheck.overallScore})`
  );
  assert.equal(auditDraft.qualityCheck.blockingIssues.length, 0);
  assert.equal(auditDraft.status, 'Awaiting Approval', 'Existing and new drafts remain Awaiting Approval without automatic publishing');

  store.drafts.push(auditDraft);
  saveAutopilotStore(store);

  console.log('\nAI ARTICLE GENERATION & QUALITY SCORING IMPROVEMENT AUDIT PASSED SUCCESSFULLY!');
}

runAiImprovementAudit().catch((err) => {
  console.error('AI Improvement Audit Failed:', err);
  process.exit(1);
});
