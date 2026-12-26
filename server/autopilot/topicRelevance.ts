import {
  type FinancialCategoryLabel,
  VALID_FINANCIAL_CATEGORIES,
} from './types.ts';

export type TopicFreshnessStatus = 'fresh' | 'aging' | 'stale' | 'unknown';

export interface TopicRelevanceEvaluation {
  relevanceScore: number; // 0 to 100
  isRelevant: boolean;
  rejectionReason: string | null;
  matchedCategory: FinancialCategoryLabel;
  sourceReliabilityTier: 'official-gov' | 'reputable-us-media';
  detectedSignals: string[];
  isDisqualified: boolean;
  freshnessStatus: TopicFreshnessStatus;
  freshnessDays: number | null;
  researchNotes: string;
}

export const MINIMUM_CONSUMER_RELEVANCE_SCORE = 65;
export const MAX_TOPIC_FRESHNESS_DAYS = 30;
export const FRESH_TOPIC_WINDOW_DAYS = 14;

interface DisqualificationRule {
  id: string;
  pattern: RegExp;
  reason: string;
}

const DISQUALIFICATION_RULES: DisqualificationRule[] = [
  {
    id: 'omb-and-recordkeeping',
    pattern:
      /\b(submission for omb review|paperwork reduction act|agency information collection activities|information collection renewal|proposed collection; comment request|omb review; comment request|request for information related to recordkeeping|system of records|privacy act of 1974)\b/i,
    reason: 'Routine administrative paperwork reduction review (OMB), information collection, or System of Records notice without consumer financial impact',
  },
  {
    id: 'meeting-notices-and-votes',
    pattern:
      /\b(closed meeting|open meeting|notational vote|sunshine act|sunshine act meetings?|sunshine act meeting notice|advisory board meeting|advisory committee meeting|consumer advisory board meeting|discount rate meetings?|roundtable meeting|board of governors open meeting|meeting of the advisory committee)\b/i,
    reason: 'Internal agency administrative meeting, notational vote, or Sunshine Act proceeding',
  },
  {
    id: 'committee-nominations-and-personnel',
    pattern:
      /\b(request for nominations|nominations for membership|advisory committee; request for nominations|committee nominations|board appointment|personnel announcement|college fed challenge|call for papers|seeks candidates for membership|appoints? [a-z\s]+ to (?:first|second|third|\d+(?:st|nd|rd|th)?) term)\b/i,
    reason: 'Agency personnel announcement, committee appointment, nomination request, or academic competition',
  },
  {
    id: 'institutional-accounting-and-audits',
    pattern:
      /\b(pcaob budget|accounting support fee|internal accounting standards|supervisory committee audits and verifications|broker-dealer financial responsibility|investment adviser recordkeeping|off-channel communications|securities loans, short positions|beneficial ownership reporting|contested director election|examinations summit|management interlocks act|corporate credit unions|survey of senior financial officers|managing reserve balances|depository institution management interlocks|regulatory capital framework)\b/i,
    reason: 'Institutional broker-dealer, audit committee, interbank plumbing, or corporate accounting standard without consumer borrowing or saving relevance',
  },
  {
    id: 'bank-holding-company-merger-approvals',
    pattern:
      /\b(announces? approval of application by [a-z0-9\s]+ (?:bancorp|bank|holdings?)|approval of bank merger|formation of bank holding company)\b/i,
    reason: 'Routine corporate bank holding company application or merger authorization without consumer loan or rate impact',
  },
  {
    id: 'routine-employee-enforcement-bars',
    pattern:
      /\b(issues? enforcement actions? with former employee of|prohibition order against former employee|cease and desist against individual employee)\b/i,
    reason: 'Individual bank employee supervisory disciplinary action with no broad consumer borrower or depositor impact',
  },
  {
    id: 'ofac-sanctions-and-cross-border',
    pattern:
      /\b(ofac sanctions|notice of ofac|specially designated nationals|sanctions actions|foreign assets control|anti-money laundering designations|russia sanctions|iran sanctions|syria sanctions|counter terrorism designations|cross-border effort to protect|extradited (?:foreign|russian|ukrainian|chinese) national)\b/i,
    reason: 'Foreign sanctions / OFAC action, international export enforcement, or foreign national criminal proceedings without US consumer lending or banking impact',
  },
  {
    id: 'non-financial-or-industrial-commerce',
    pattern:
      /\b(viticultural area|alcohol and tobacco tax|federal procurement|defense production act|terrorism risk insurance program data call|insurer data call|maritime administration|environmental protection agency|safety-harness|made in the usa claims|franchise rule|climate impacts of gasoline)\b/i,
    reason: 'Non-consumer industrial, manufacturing, agricultural, franchise commercial dispute, or environmental notice',
  },
  {
    id: 'routine-tax-forms-and-recordkeeping',
    pattern:
      /\b(u\.s\. (?:trust and estate|business|tax-exempt organization) income tax returns and related forms|quarterly federal excise tax return|recordkeeping for tax return and operational report)\b/i,
    reason: 'Routine IRS administrative tax form or business reporting specification notice without consumer borrowing or savings relevance',
  },
  {
    id: 'securities-and-corporate-investor-fraud',
    pattern:
      /\b(inflating (?:millions of dollars of )?revenue to attract private investors|unregistered securities offering|insider trading|crypto asset securities|misleading private investors|pump and dump|hedge fund fraud|beneficial ownership reporting violations)\b/i,
    reason: 'Securities market fraud, private equity dispute, or investor offering litigation without consumer credit or loan relevance',
  },
  {
    id: 'non-borrower-retail-or-tech-privacy',
    pattern:
      /\b(children['’]s privacy law|turning its gemini service on by default for children|family dollar stores in price transparency|hims and hers engaged in deceptive and unlawful privacy practices|dollar general charged consumers more than advertised)\b/i,
    reason: 'General retail store shelf pricing or non-financial tech privacy dispute without credit, loan, or banking relevance',
  },
  {
    id: 'generic-corporate-pr-and-earnings',
    pattern:
      /\b(q[1-4]\s+20\d{2}\s+(?:financial\s+results|earnings\s+release)|quarterly\s+(?:earnings|financial\s+results)\s+(?:conference\s+call|release)|declares\s+quarterly\s+(?:cash\s+)?dividend|announces?\s+(?:appointment|promotion)\s+of\s+[a-z\s]+\s+as\s+(?:chief|svp|vp|evp|president|director)|rings?\s+the\s+(?:opening|closing)\s+bell|sponsored\s+content|partner\s+spotlight\s+press\s+release)\b/i,
    reason: 'Generic corporate earnings, executive personnel PR announcement, or promotional press release without consumer educational value',
  },
  {
    id: 'unrelated-ip-or-civil-litigation',
    pattern:
      /\b(patent\s+infringement\s+lawsuit|copyright\s+infringement\s+claim|trademark\s+opposition\s+proceeding|employment\s+discrimination\s+settlement\s+with\s+non-financial)\b/i,
    reason: 'Unrelated intellectual property or civil litigation notice without US consumer financial relevance',
  },
];

interface CategoryDefinition {
  label: FinancialCategoryLabel;
  headlineStrong: RegExp[];
  snippetStrong: RegExp[];
  supporting: RegExp[];
}

const CATEGORY_DEFINITIONS: CategoryDefinition[] = [
  {
    label: 'Mortgages',
    headlineStrong: [
      /\b(mortgage|mortgages|home loan|home equity|heloc|fha loan|va loan|usda loan|jumbo mortgage|conventional mortgage|refinance|refinancing|mortgage rate|mortgage rates|housing affordability|homebuyer|down payment assistance|foreclosure|closing costs|title insurance|escrow|fannie mae|freddie mac|higher-priced mortgage|streamlining mortgage servicing|regulation x)\b/i,
    ],
    snippetStrong: [
      /\b(30-year fixed|15-year fixed|conforming loan limit|mortgage backed|mortgage lending|home purchase|mortgage servicer|mortgage servicing|first-time homebuyer|streamline mortgage servicing|appraisal requirements for higher-priced mortgage)\b/i,
    ],
    supporting: [
      /\b(housing market|property appraisal|residential real estate|homeowner|borrowers experiencing payment difficulties)\b/i,
    ],
  },
  {
    label: 'Credit Cards',
    headlineStrong: [
      /\b(credit card|credit cards|charge card|cardholder|cardholders|card rewards|cash back card|interchange fee|credit card late fee|credit card apr|balance transfer|credit card limit|card agreement|bilt consumers|credit cards, hoepa|credit card complaint)\b/i,
    ],
    snippetStrong: [
      /\b(schumer box|introductory 0% apr|revolving credit|credit card debt|card issuer|rewards program|credit line|co-branded credit card|credit card payment)\b/i,
    ],
    supporting: [
      /\b(payment card|visa|mastercard|amex|discover|point of sale)\b/i,
    ],
  },
  {
    label: 'Credit Building',
    headlineStrong: [
      /\b(credit score|credit scores|credit report|credit reports|credit reporting|consumer credit report|credit file|fico score|vantagescore|credit bureau|credit bureaus|equifax|experian|transunion|credit freeze|credit building|credit builder|dispute credit|credit repair|medical debt reporting|fair credit reporting act|fcra disclosures)\b/i,
    ],
    snippetStrong: [
      /\b(credit file accuracy|delinquent account|charge-off|credit utilization|authorized user|secured credit card|negative mark on credit|debt collection abuse|collection agency|credit monitoring|thin credit file|credit history repair)\b/i,
    ],
    supporting: [
      /\b(credit history|credit profile|creditworthiness|consumer reporting agency)\b/i,
    ],
  },
  {
    label: 'Banking and Savings',
    headlineStrong: [
      /\b(checking account|savings account|high-yield savings|hysa|certificate of deposit|cd rate|cd rates|annual percentage yield|apy|overdraft fee|nsf fee|insufficient funds fee|deposit insurance|fdic|ncua|bank fee|bank fees|credit union deposit|debanking|retail bank account|fednow|u\.s\. treasury average interest rates update)\b/i,
    ],
    snippetStrong: [
      /\b(direct deposit|early direct deposit|money market account|cash management account|savings rate|unbanked|underbanked|checking fees|wire transfer fee|consumer deposit|deposit interest|insured status|field of membership)\b/i,
    ],
    supporting: [
      /\b(commercial bank|retail banking|credit union|checking|savings|liquidity|deposit account)\b/i,
    ],
  },
  {
    label: 'Auto Loans',
    headlineStrong: [
      /\b(auto loan|auto loans|car loan|car loans|vehicle financing|car dealership financing|auto dealership financing|dealership financing|used car financing|new car financing|auto refinance|car repossession|vehicle repossession|gap insurance|auto lending|auto finance|car finance|deceptive auto pricing|leader automotive group)\b/i,
    ],
    snippetStrong: [
      /\b(auto interest rate|car payment|loan to value auto|auto lease buyout|dealer markup|dealership markups|subprime auto|car buyer|car buyers|vehicle financing)\b/i,
    ],
    supporting: [
      /\b(automobile financing|motor vehicle|dealership finance)\b/i,
    ],
  },
  {
    label: 'Personal Loans',
    headlineStrong: [
      /\b(personal loan|personal loans|installment loan|installment loans|unsecured loan|debt consolidation loan|payday loan|payday loans|payday alternative loan|peer-to-peer loan|buy now, pay later|buy now pay later|bnpl|emergency loan|signature loan|consumer leasing|regulation m|truth in lending|regulation z|consumer credit transactions?)\b/i,
    ],
    snippetStrong: [
      /\b(loan origination fee|predatory lending|usury rate|apr on loans|fixed rate installment|personal line of credit|cash advance app|klarna|affirm|afterpay)\b/i,
    ],
    supporting: [
      /\b(unsecured debt|borrower protection|consumer lending|short-term loan)\b/i,
    ],
  },
  {
    label: 'Insurance',
    headlineStrong: [
      /\b(homeowners insurance|auto insurance|car insurance|renters insurance|life insurance|term life|whole life|health insurance premium|property insurance|flood insurance|insurance premiums?|policyholder rights?|insurance deductibles?|property and casualty insurance)\b/i,
    ],
    snippetStrong: [
      /\b(insurance claims?|insurance coverage|insurance rate hikes?|property and casualty|property casualty|underwriting risks?|policy non-renewals?|insurer non-renewals?|state insurance commissioner|policyholder protection)\b/i,
    ],
    supporting: [
      /\b(casualty|liability coverage|deductibles?|policyholders?)\b/i,
    ],
  },
  {
    label: 'Business Loans',
    headlineStrong: [
      /\b(small business loan|small business loans|sba loan|sba loans|sba 7\(a\)|sba 504|commercial loan|business line of credit|merchant cash advance|working capital loan|equipment financing|section 1071|small business credit|small business financing)\b/i,
    ],
    snippetStrong: [
      /\b(commercial lending|entrepreneur financing|business credit score|commercial borrower|small business administration|sba lending|commercial line of credit)\b/i,
    ],
    supporting: [
      /\b(small business owner|commercial credit|working capital|small enterprise borrower)\b/i,
    ],
  },
];

// Broad consumer-impacting developments that boost relevance score
const CONSUMER_IMPACT_SIGNALS = [
  {
    pattern: /\b(interest rates?|apr\b|annual percentage rate|rate hikes?|rate cuts?|fed rate|discount rate|benchmark rate)\b/i,
    label: 'Interest Rate / APR',
  },
  {
    pattern: /\b(overdraft|late fees?|junk fees?|hidden fees?|bank fees?|origination fees?|nsf fees?|unauthorized fees?)\b/i,
    label: 'Consumer Fees',
  },
  {
    pattern:
      /\b(cfpb|consumer financial protection|ftc\b|truth in lending|tila|equal credit opportunity|ecoa|consumer leasing|debanking|regulation [xzmp])\b/i,
    label: 'Federal Consumer Protection & Lending Rules',
  },
  {
    pattern: /\b(credit scores?|credit reports?|credit reporting|consumer credit|fico|medical debt|credit bureaus?|fcra)\b/i,
    label: 'Credit Guidance & Reporting',
  },
  {
    pattern:
      /\b(lending rules?|borrower eligibility|loan limits?|debt consolidation|mortgage rates?|mortgage servicing|down payment)\b/i,
    label: 'Borrowing & Lending Conditions',
  },
  {
    pattern: /\b(savings yields?|apy\b|deposit insurance|high-yield savings|fdic insured|ncua insured)\b/i,
    label: 'Savings & APY',
  },
  {
    pattern:
      /\b(premium increases?|insurance coverage|policyholder protection|insurance premiums?|homeowners insurance|auto insurance|deductibles?)\b/i,
    label: 'Insurance Protection & Premiums',
  },
  {
    pattern: /\b(u\.s\. treasury average interest rates update)\b/i,
    label: 'Treasury Benchmark Interest Rate',
  },
];

export function determineSourceReliabilityTier(
  sourceOrg: string,
  sourceUrl: string,
  explicitTier?: 'official-gov' | 'reputable-us-media'
): 'official-gov' | 'reputable-us-media' {
  if (explicitTier) return explicitTier;

  const urlLower = sourceUrl.toLowerCase();
  const orgLower = sourceOrg.toLowerCase();

  if (
    urlLower.includes('.gov') ||
    urlLower.includes('federalregister.gov') ||
    urlLower.includes('consumerfinance.gov') ||
    urlLower.includes('federalreserve.gov') ||
    urlLower.includes('fdic.gov') ||
    urlLower.includes('ftc.gov') ||
    urlLower.includes('sec.gov') ||
    urlLower.includes('ncua.gov') ||
    urlLower.includes('treasury.gov') ||
    urlLower.includes('fhfa.gov') ||
    urlLower.includes('sba.gov') ||
    urlLower.includes('hud.gov') ||
    urlLower.includes('occ.gov') ||
    urlLower.includes('irs.gov') ||
    urlLower.includes('finra.org') ||
    urlLower.includes('investor.gov') ||
    orgLower.includes('cfpb') ||
    orgLower.includes('consumer financial protection bureau') ||
    orgLower.includes('federal reserve') ||
    orgLower.includes('fdic') ||
    orgLower.includes('ftc') ||
    orgLower.includes('treasury') ||
    orgLower.includes('ncua') ||
    orgLower.includes('fhfa') ||
    orgLower.includes('small business administration') ||
    orgLower.includes('naic')
  ) {
    return 'official-gov';
  }

  return 'reputable-us-media';
}

export function evaluateTopicFreshness(
  publishedAt?: string | null,
  nowMs: number = Date.now()
): { freshnessStatus: TopicFreshnessStatus; freshnessDays: number | null } {
  if (!publishedAt || !String(publishedAt).trim()) {
    return { freshnessStatus: 'unknown', freshnessDays: null };
  }
  const ms = Date.parse(String(publishedAt).trim());
  if (!Number.isFinite(ms)) {
    return { freshnessStatus: 'unknown', freshnessDays: null };
  }
  const ageDays = Math.max(0, Math.round((nowMs - ms) / (1000 * 60 * 60 * 24)));
  if (ageDays > MAX_TOPIC_FRESHNESS_DAYS) {
    return { freshnessStatus: 'stale', freshnessDays: ageDays };
  }
  if (ageDays > FRESH_TOPIC_WINDOW_DAYS) {
    return { freshnessStatus: 'aging', freshnessDays: ageDays };
  }
  return { freshnessStatus: 'fresh', freshnessDays: ageDays };
}

function findBestCategoryMatch(head: string, snip: string): FinancialCategoryLabel | null {
  let highestScore = 0;
  let bestCategory: FinancialCategoryLabel | null = null;

  for (const cat of CATEGORY_DEFINITIONS) {
    let score = 0;
    for (const pat of cat.headlineStrong) {
      if (pat.test(head)) score += 50;
    }
    for (const pat of cat.snippetStrong) {
      if (pat.test(snip)) score += 30;
      else if (pat.test(head)) score += 25;
    }
    for (const pat of cat.supporting) {
      if (pat.test(head)) score += 15;
      if (pat.test(snip)) score += 10;
    }

    if (score > highestScore) {
      highestScore = score;
      bestCategory = cat.label;
    }
  }

  return highestScore >= 15 ? bestCategory : null;
}

export function classifyFinancialCategory(
  headline: string,
  snippet: string,
  fallback: FinancialCategoryLabel = 'Personal Loans'
): FinancialCategoryLabel {
  const head = headline.trim();
  const snip = snippet.trim();

  const matched = findBestCategoryMatch(head, snip);
  if (matched) {
    return matched;
  }

  return VALID_FINANCIAL_CATEGORIES.includes(fallback) ? fallback : 'Personal Loans';
}

export function evaluateTopicRelevance(
  headline: string,
  snippet: string,
  sourceOrg: string,
  sourceUrl: string,
  explicitTrustTier?: 'official-gov' | 'reputable-us-media',
  publishedAt?: string | null
): TopicRelevanceEvaluation {
  const head = headline.trim();
  const snip = snippet.trim();
  const combined = `${head} ${snip}`;
  const detectedSignals: string[] = [];

  const sourceReliabilityTier = determineSourceReliabilityTier(
    sourceOrg,
    sourceUrl,
    explicitTrustTier
  );
  const { freshnessStatus, freshnessDays } = evaluateTopicFreshness(publishedAt);

  // Reject low-trust wire services directly
  const urlLower = sourceUrl.toLowerCase();
  if (
    /\b(prnewswire\.com|globenewswire\.com|businesswire\.com|accesswire\.com)\b/i.test(urlLower)
  ) {
    const bestMatch = findBestCategoryMatch(head, snip) || 'Personal Loans';
    return {
      relevanceScore: 0,
      isRelevant: false,
      rejectionReason: 'Generic corporate PR wire release without independent regulatory or consumer editorial authority',
      matchedCategory: bestMatch,
      sourceReliabilityTier,
      detectedSignals: ['disqualified: pr-wire'],
      isDisqualified: true,
      freshnessStatus,
      freshnessDays,
      researchNotes: `Screened out: commercial PR wire source (${sourceOrg}).`,
    };
  }

  // 1. Strict Disqualification Check
  for (const rule of DISQUALIFICATION_RULES) {
    if (rule.pattern.test(combined)) {
      const bestMatch = findBestCategoryMatch(head, snip);
      return {
        relevanceScore: 0,
        isRelevant: false,
        rejectionReason: rule.reason,
        matchedCategory: bestMatch || 'Personal Loans',
        sourceReliabilityTier,
        detectedSignals: ['disqualified: ' + rule.id],
        isDisqualified: true,
        freshnessStatus,
        freshnessDays,
        researchNotes: `Disqualified (${rule.id}): ${rule.reason}`,
      };
    }
  }

  // 1b. Outdated source check (>365 days old)
  if (freshnessStatus === 'stale') {
    const bestMatch = findBestCategoryMatch(head, snip) || 'Personal Loans';
    const ageNote = `${freshnessDays} days old`;
    return {
      relevanceScore: 25,
      isRelevant: false,
      rejectionReason: `Outdated topic source (${ageNote}; exceeds ${MAX_TOPIC_FRESHNESS_DAYS}-day consumer freshness policy)`,
      matchedCategory: bestMatch,
      sourceReliabilityTier,
      detectedSignals: ['stale-source'],
      isDisqualified: false,
      freshnessStatus,
      freshnessDays,
      researchNotes: `Category candidate: ${bestMatch}. Rejected due to stale source publication date (${ageNote}).`,
    };
  }

  // 2. Multi-Signal Category Scoring
  let matchedCategory: FinancialCategoryLabel = 'Personal Loans';
  let bestCatScore = 0;
  let hasHeadlineMatch = false;

  for (const cat of CATEGORY_DEFINITIONS) {
    let currentCatScore = 0;

    for (const pat of cat.headlineStrong) {
      if (pat.test(head)) {
        currentCatScore += 45;
        detectedSignals.push(`headline: ${cat.label}`);
        hasHeadlineMatch = true;
      } else if (pat.test(snip)) {
        currentCatScore += 25;
        detectedSignals.push(`snippet: ${cat.label}`);
      }
    }
    for (const pat of cat.snippetStrong) {
      if (pat.test(head)) {
        currentCatScore += 35;
        detectedSignals.push(`headline: ${cat.label}`);
        hasHeadlineMatch = true;
      } else if (pat.test(snip)) {
        currentCatScore += 20;
        detectedSignals.push(`snippet: ${cat.label}`);
      }
    }
    for (const pat of cat.supporting) {
      if (pat.test(head)) currentCatScore += 12;
      else if (pat.test(snip)) currentCatScore += 8;
    }

    if (currentCatScore > bestCatScore) {
      bestCatScore = currentCatScore;
      matchedCategory = cat.label;
    }
  }
  const categoryScore = bestCatScore;

  // 3. Consumer Financial Impact Signals
  let impactScore = 0;
  for (const sig of CONSUMER_IMPACT_SIGNALS) {
    if (sig.pattern.test(combined)) {
      impactScore += 12;
      detectedSignals.push(`signal: ${sig.label}`);
    }
  }
  impactScore = Math.min(36, impactScore);

  // 4. Source Reliability & Freshness Authority Adjustment
  let authorityBonus = 0;
  if (sourceReliabilityTier === 'official-gov') {
    authorityBonus = 10;
    detectedSignals.push('source: official-gov');
  } else {
    authorityBonus = 5;
  }

  let freshnessAdjustment = 0;
  if (freshnessStatus === 'fresh') {
    freshnessAdjustment = 4;
    detectedSignals.push(`freshness: ${freshnessDays ?? 0}d`);
  } else if (freshnessStatus === 'aging') {
    freshnessAdjustment = -4;
    detectedSignals.push(`aging: ${freshnessDays ?? '?'}d`);
  }

  // 5. Calculate Final Score (0 - 100)
  // Must demonstrate genuine consumer borrowing, credit, savings, or insurance impact
  let totalScore = 0;

  if (categoryScore >= 35) {
    // Clear category match
    totalScore = categoryScore + impactScore + authorityBonus + freshnessAdjustment;
  } else if (categoryScore >= 20 && impactScore >= 12) {
    // Moderate category match with explicit consumer impact signal
    totalScore = categoryScore + impactScore + authorityBonus + freshnessAdjustment;
  } else if (impactScore >= 24 && hasHeadlineMatch) {
    // High consumer protection/rates signals with at least some headline indicator
    totalScore = 40 + impactScore + authorityBonus + freshnessAdjustment;
  } else {
    // Lacks consumer financial substance or only has weak tangential mentions
    totalScore = categoryScore + impactScore;
  }

  const finalScore = Math.min(100, Math.max(0, Math.round(totalScore)));
  const isRelevant = finalScore >= MINIMUM_CONSUMER_RELEVANCE_SCORE;

  let rejectionReason: string | null = null;
  if (!isRelevant) {
    if (finalScore < 30) {
      rejectionReason =
        'No direct US consumer financial, borrowing, or savings relevance detected in headline or summary';
    } else {
      rejectionReason = `Insufficient consumer financial impact score (${finalScore}/100; minimum threshold is ${MINIMUM_CONSUMER_RELEVANCE_SCORE})`;
    }
  }

  const signalSummary =
    detectedSignals.filter((s) => s.startsWith('signal: ')).map((s) => s.replace('signal: ', '')).join(', ') ||
    'General category alignment';
  const ageText = freshnessDays !== null ? `${freshnessDays}d old (${freshnessStatus})` : 'date unverified';
  const researchNotes = isRelevant
    ? `Verified ${sourceReliabilityTier} source (${sourceOrg}; ${ageText}). Focus: ${matchedCategory}. Consumer impact signals: ${signalSummary}. Verify primary official terms and avoid ungrounded rate/approval claims.`
    : `Screened out (${finalScore}/100; ${ageText}): ${rejectionReason}`;

  return {
    relevanceScore: finalScore,
    isRelevant,
    rejectionReason,
    matchedCategory,
    sourceReliabilityTier,
    detectedSignals,
    isDisqualified: false,
    freshnessStatus,
    freshnessDays,
    researchNotes,
  };
}

