import {
  type AutopilotArticleDraft,
  type AutopilotStoreState,
  CATEGORY_LABEL_TO_SLUG,
  type FinancialCategoryLabel,
  type InternalLinkSuggestion,
  type QualityCheckResult,
} from './types.ts';
import { EXISTING_PUBLIC_ARTICLES_SEED } from './store.ts';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were',
  'how', 'what', 'when', 'why', 'your', 'you', 'can', 'will', 'about', 'into',
  'over', 'under', 'than', 'then', 'have', 'has', 'had', 'not', 'but', 'all',
  'new', 'announced', 'announces', 'press', 'release', 'report', 'update', 'federal',
  'consumer', 'consumers', 'financial', 'guide', 'explained', 'united', 'states', 'us',
]);

export function tokenizeTitle(text: string): Set<string> {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  return new Set(tokens);
}

export function computeTitleSimilarity(titleA: string, titleB: string): number {
  const aNorm = titleA.toLowerCase().trim();
  const bNorm = titleB.toLowerCase().trim();
  if (!aNorm || !bNorm) return 0;
  if (aNorm === bNorm) return 1;

  const tokensA = tokenizeTitle(aNorm);
  const tokensB = tokenizeTitle(bNorm);
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let overlap = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) overlap += 1;
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  return union > 0 ? Number((overlap / union).toFixed(3)) : 0;
}

export function findClosestDuplicate(
  candidateTitle: string,
  candidateUrl: string | null,
  store: AutopilotStoreState,
  excludeDraftId?: string
): { similarityScore: number; duplicateOfTitle: string | null; exactUrlMatch: boolean } {
  if (candidateUrl) {
    const normalizedUrl = candidateUrl.trim().toLowerCase();
    const existingItemWithUrl = store.researchQueue.find(
      (q) =>
        q.sourceUrl.trim().toLowerCase() === normalizedUrl &&
        q.status !== 'failed'
    );
    if (existingItemWithUrl && existingItemWithUrl.draftId !== excludeDraftId) {
      return {
        similarityScore: 1,
        duplicateOfTitle: existingItemWithUrl.headline,
        exactUrlMatch: true,
      };
    }

    const existingDraftWithUrl = store.drafts.find(
      (d) =>
        d.id !== excludeDraftId &&
        d.status !== 'Rejected' &&
        d.sourceReferences.some((ref) => ref.url.trim().toLowerCase() === normalizedUrl)
    );
    if (existingDraftWithUrl) {
      return {
        similarityScore: 1,
        duplicateOfTitle: existingDraftWithUrl.title,
        exactUrlMatch: true,
      };
    }
  }

  let bestScore = 0;
  let bestTitle: string | null = null;

  const comparisonPool: string[] = [
    ...EXISTING_PUBLIC_ARTICLES_SEED.map((a) => a.title),
    ...store.knownExternalArticles.map((a) => a.title),
    ...store.drafts
      .filter((d) => d.id !== excludeDraftId && d.status !== 'Rejected')
      .map((d) => d.title),
  ];

  for (const existingTitle of comparisonPool) {
    const score = computeTitleSimilarity(candidateTitle, existingTitle);
    if (score > bestScore) {
      bestScore = score;
      bestTitle = existingTitle;
    }
  }

  return {
    similarityScore: bestScore,
    duplicateOfTitle: bestTitle,
    exactUrlMatch: false,
  };
}

export function buildInternalLinkSuggestions(
  categoryLabel: FinancialCategoryLabel,
  articleText: string
): InternalLinkSuggestion[] {
  const categorySlug = CATEGORY_LABEL_TO_SLUG[categoryLabel];
  const suggestions: InternalLinkSuggestion[] = [
    {
      label: `Compare ${categoryLabel} Guides & Tools`,
      targetPath: `/${categorySlug}`,
      reason: 'Primary FinovaX financial category hub',
    },
  ];

  const lower = articleText.toLowerCase();
  for (const seed of EXISTING_PUBLIC_ARTICLES_SEED) {
    const seedTokens = tokenizeTitle(seed.title);
    let matches = 0;
    for (const token of seedTokens) {
      if (lower.includes(token)) matches += 1;
    }
    if (matches >= 2 || seed.category === categoryLabel) {
      suggestions.push({
        label: seed.title,
        targetPath: `/blog/${seed.slug}`,
        reason: `Related FinovaX educational guide (${seed.category})`,
      });
    }
  }

  if (!suggestions.some((s) => s.targetPath === '/editorial-policy')) {
    suggestions.push({
      label: 'FinovaX Editorial Standards & Verification Policy',
      targetPath: '/editorial-policy',
      reason: 'Transparency and methodology reference',
    });
  }

  return suggestions.slice(0, 4);
}

const PROHIBITED_ADVICE_PATTERNS: { pattern: RegExp; reason: string }[] = [
  {
    pattern: /\b(guaranteed approval|100% approved|instant guaranteed|zero risk|risk-free return)\b/i,
    reason: 'Contains prohibited guarantee claim ("guaranteed approval" / "risk-free").',
  },
  {
    pattern: /\b(we recommend you apply|you should open|you must refinance|personalized financial advice|guaranteed to save \$?\d+)\b/i,
    reason: 'Contains personalized financial recommendation or guaranteed savings claim.',
  },
  {
    pattern: /\b(apply now and get \$?\d+|pre-approved for \$?\d+)\b/i,
    reason: 'Contains promotional solicitation or implied pre-approval.',
  },
];

const HIGH_RISK_TOPICS_PATTERN =
  /\b(enforcement action|cease and desist|bank failure|receivership|fdic closed|federal funds rate|fomc|interest rate cut|interest rate hike|rule change|final rule|consent order|sec charges|scam alert)\b/i;

export function runQualityAndSafetyAudit(
  draft: Pick<
    AutopilotArticleDraft,
    | 'id'
    | 'title'
    | 'seoTitle'
    | 'seoDescription'
    | 'excerpt'
    | 'bodyMarkdown'
    | 'faqs'
    | 'keyTakeaways'
    | 'sourceReferences'
    | 'sourcePublishedAt'
    | 'offerMeta'
  >,
  store: AutopilotStoreState,
  minQualityScore = 78
): QualityCheckResult {
  const combinedText = `${draft.title}\n${draft.excerpt}\n${draft.bodyMarkdown}`;
  const checks: QualityCheckResult['checks'] = [];
  const warnings: string[] = [];
  const blockingIssues: string[] = [];
  let score = 100;

  // 1. Source reliability & valid HTTPS URL check
  const validSources = (draft.sourceReferences || []).filter((ref) => {
    try {
      const u = new URL(ref.url);
      return u.protocol === 'https:' && Boolean(ref.title.trim()) && Boolean(ref.publisher.trim());
    } catch {
      return false;
    }
  });
  const hasReliableSource = validSources.length >= 1;
  checks.push({
    id: 'source-reliability',
    label: 'Source Reliability & Valid URLs',
    passed: hasReliableSource,
    detail: hasReliableSource
      ? `${validSources.length} verified HTTPS source reference(s) attached.`
      : 'Missing valid HTTPS source citation.',
  });
  if (!hasReliableSource) {
    score -= 35;
    blockingIssues.push('No valid HTTPS official or reputable source reference attached.');
  }

  // 2. Date & freshness check
  const refDateRaw = draft.sourcePublishedAt || validSources[0]?.publishedAt || '';
  const refMs = Date.parse(refDateRaw);
  const ageDays = Number.isFinite(refMs) ? (Date.now() - refMs) / (1000 * 60 * 60 * 24) : 999;
  const dateOk = Number.isFinite(refMs) && ageDays <= 365;
  checks.push({
    id: 'date-freshness',
    label: 'Publication Date Verification',
    passed: dateOk,
    detail: Number.isFinite(refMs)
      ? `Source dated ${new Date(refMs).toISOString().slice(0, 10)} (${Math.max(0, Math.round(ageDays))} days old).`
      : 'Source publication date could not be verified.',
  });
  if (!dateOk) {
    score -= 15;
    warnings.push('Source date is older than 12 months or missing exact timestamp.');
  }

  // 3. Duplicate content check
  const dup = findClosestDuplicate(draft.title, null, store, draft.id);
  const duplicateOk = dup.similarityScore < 0.65;
  checks.push({
    id: 'duplicate-check',
    label: 'Duplicate Topic Screening',
    passed: duplicateOk,
    detail: dup.duplicateOfTitle
      ? `Highest similarity ${(dup.similarityScore * 100).toFixed(0)}% against "${dup.duplicateOfTitle.slice(0, 60)}".`
      : 'No overlapping existing FinovaX articles detected.',
  });
  if (!duplicateOk) {
    score -= 30;
    blockingIssues.push(`Too similar to existing article "${dup.duplicateOfTitle}".`);
  } else if (dup.similarityScore >= 0.45) {
    score -= 8;
    warnings.push(`Moderate topic overlap (${(dup.similarityScore * 100).toFixed(0)}%) with "${dup.duplicateOfTitle}".`);
  }

  // 4. Prohibited advice / misleading financial claims check
  const matchedAdviceIssues: string[] = [];
  for (const rule of PROHIBITED_ADVICE_PATTERNS) {
    if (rule.pattern.test(combinedText)) {
      matchedAdviceIssues.push(rule.reason);
    }
  }
  const complianceOk = matchedAdviceIssues.length === 0;
  checks.push({
    id: 'compliance-safety',
    label: 'Financial Advice & Misleading Claims Guard',
    passed: complianceOk,
    detail: complianceOk
      ? 'Uses neutral educational framing without personalized advice or approval guarantees.'
      : matchedAdviceIssues.join(' '),
  });
  if (!complianceOk) {
    score -= 40;
    blockingIssues.push(...matchedAdviceIssues);
  }

  // 5. Educational depth & SEO structure check
  const wordCount = draft.bodyMarkdown.trim().split(/\s+/).filter(Boolean).length;
  const hasStructure =
    wordCount >= 380 &&
    /^##\s+/m.test(draft.bodyMarkdown) &&
    (draft.faqs?.length || 0) >= 2 &&
    (draft.keyTakeaways?.length || 0) >= 3 &&
    draft.seoTitle.length >= 20 &&
    draft.seoDescription.length >= 60;
  checks.push({
    id: 'educational-depth',
    label: 'Originality, Structure & SEO Completeness',
    passed: hasStructure,
    detail: `${wordCount} words, ${draft.faqs?.length || 0} FAQs, ${draft.keyTakeaways?.length || 0} takeaways, SEO meta length ${draft.seoDescription.length} chars.`,
  });
  if (!hasStructure) {
    score -= 18;
    warnings.push('Article structure, word count (<380 words), FAQs, or SEO meta tags need enrichment.');
  }

  // 6. Educational disclaimer presence check
  const hasEducationalCaveat =
    /\b(educational|confirm.*directly|licensed lender|licensed provider|not financial advice|not legal or tax advice)\b/i.test(
      combinedText
    );
  checks.push({
    id: 'disclosure-framing',
    label: 'Consumer Verification & Disclaimer Framing',
    passed: hasEducationalCaveat,
    detail: hasEducationalCaveat
      ? 'Includes consumer reminder to verify official terms directly.'
      : 'Missing explicit consumer verification / educational disclaimer reminder.',
  });
  if (!hasEducationalCaveat) {
    score -= 10;
    warnings.push('Add a clear educational disclaimer and direct-provider verification reminder.');
  }

  // 7. Unsupported commercial rate / specific lender quote guard
  const mentionsFakeLenderRate =
    /\b(lender a|lender b|acme bank|sample lender|verified apr of \d+\.\d+%)\b/i.test(combinedText);
  const ratesSafe = !mentionsFakeLenderRate;
  checks.push({
    id: 'no-fabricated-rates',
    label: 'Unsupported Lender Rate / Demo Label Check',
    passed: ratesSafe,
    detail: ratesSafe
      ? 'No placeholder lender names or unsupported live rate quotes detected.'
      : 'Detected placeholder lender name or unverified rate label.',
  });
  if (!ratesSafe) {
    score -= 35;
    blockingIssues.push('Detected placeholder lender text or unverified rate claim.');
  }

  const finalScore = Math.max(0, Math.min(100, score));
  const isHighRisk = HIGH_RISK_TOPICS_PATTERN.test(combinedText) || blockingIssues.length > 0;
  const riskLevel: QualityCheckResult['riskLevel'] =
    blockingIssues.length > 0 || isHighRisk
      ? 'high'
      : warnings.length > 0
      ? 'medium'
      : 'low';

  const passed = blockingIssues.length === 0 && finalScore >= minQualityScore;
  const requiresOwnerApproval = !passed || riskLevel === 'high';

  return {
    overallScore: finalScore,
    passed,
    riskLevel,
    requiresOwnerApproval,
    summary: passed
      ? riskLevel === 'high'
        ? `Quality score ${finalScore}/100 passed, but flagged high-impact regulatory/rate topic requiring owner review.`
        : `Passed all ${checks.filter((c) => c.passed).length}/${checks.length} quality & compliance checks (${finalScore}/100).`
      : `Held for review (${finalScore}/100): ${blockingIssues[0] || warnings[0] || 'Needs editorial review.'}`,
    checks,
    warnings,
    blockingIssues,
  };
}
