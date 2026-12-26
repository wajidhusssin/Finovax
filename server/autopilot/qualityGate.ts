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
  // Legacy/imported article records may contain missing titles; treat them as non-matches.
  const aNorm = typeof titleA === 'string' ? titleA.toLowerCase().trim() : '';
  const bNorm = typeof titleB === 'string' ? titleB.toLowerCase().trim() : '';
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
    ...store.researchQueue
      .filter((q) => q.status !== 'failed' && q.status !== 'duplicate-skipped')
      .map((q) => q.headline),
  ].filter((title): title is string => typeof title === 'string' && title.trim().length > 0);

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
  {
    pattern: /\b(guaranteed (?:credit score boost|apr reduction|investment return)|boost your score by \d+ points overnight)\b/i,
    reason: 'Contains prohibited guarantee of credit-score or financial return outcome.',
  },
];

const UNSUPPORTED_CLAIM_PATTERNS: { pattern: RegExp; reason: string }[] = [
  {
    pattern: /\b(lender a|lender b|acme bank|sample lender|verified apr of \d+\.\d+%)\b/i,
    reason: 'Detected placeholder lender text or unverified specific rate label.',
  },
  {
    pattern: /\b(100% of americans|every consumer saves \$\d+|proven to double your savings)\b/i,
    reason: 'Detected unsupported blanket statistical or outcome claim without primary source citation.',
  },
];

const HIGH_RISK_TOPICS_PATTERN =
  /\b(enforcement action|cease and desist|bank failure|receivership|fdic closed|federal funds rate|fomc|interest rate cut|interest rate hike|rule change|final rule|consent order|sec charges|scam alert)\b/i;

export interface HeadingHierarchyResult {
  outline: { level: 'H1' | 'H2' | 'H3'; text: string }[];
  hasInlineH1: boolean;
  hasSkippedLevel: boolean;
  h2Count: number;
  h3Count: number;
  isValid: boolean;
  issues: string[];
}

export function extractMarkdownHeadingOutline(
  title: string,
  bodyMarkdown: string
): HeadingHierarchyResult {
  const safeTitle = typeof title === 'string' ? title.trim() : '';
  const safeBodyMarkdown = typeof bodyMarkdown === 'string' ? bodyMarkdown : '';
  const outline: { level: 'H1' | 'H2' | 'H3'; text: string }[] = [];
  if (safeTitle) {
    outline.push({ level: 'H1', text: safeTitle });
  }

  let hasInlineH1 = false;
  let hasSkippedLevel = false;
  let h2Count = 0;
  let h3Count = 0;
  let lastLevel = 1; // H1 is article title
  const issues: string[] = [];

  for (const rawLine of safeBodyMarkdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    const match = /^(#{1,6})\s+(.+)$/.exec(line);
    if (!match) continue;
    const level = match[1].length;
    const text = match[2].trim();

    if (level === 1) {
      hasInlineH1 = true;
      issues.push(`Inline H1 "# ${text}" found in bodyMarkdown; article title already serves as single page H1.`);
    } else if (level === 2) {
      h2Count += 1;
      outline.push({ level: 'H2', text });
      lastLevel = 2;
    } else if (level === 3) {
      if (lastLevel < 2) {
        hasSkippedLevel = true;
        issues.push(`Heading "### ${text}" appears before any ## H2 section.`);
      }
      h3Count += 1;
      outline.push({ level: 'H3', text });
      lastLevel = 3;
    } else {
      if (level - lastLevel > 1) {
        hasSkippedLevel = true;
        issues.push(`Skipped heading hierarchy to H${level} ("${text}").`);
      }
      lastLevel = level;
    }
  }

  if (h2Count === 0) {
    issues.push('Missing ## H2 section headings in article body.');
  }

  return {
    outline,
    hasInlineH1,
    hasSkippedLevel,
    h2Count,
    h3Count,
    isValid: !hasInlineH1 && !hasSkippedLevel && h2Count >= 1,
    issues,
  };
}

export interface KeywordStuffingResult {
  isStuffed: boolean;
  offendingTerm: string | null;
  detail: string;
}

export function detectKeywordStuffing(
  bodyMarkdown: string,
  keywords: string[] = []
): KeywordStuffingResult {
  const cleanWords = bodyMarkdown
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));

  if (cleanWords.length < 40) {
    return { isStuffed: false, offendingTerm: null, detail: 'No keyword stuffing detected.' };
  }

  // Check explicit target keywords density
  const bodyLower = bodyMarkdown.toLowerCase();
  const totalWords = bodyMarkdown.trim().split(/\s+/).filter(Boolean).length;
  for (const rawKw of keywords) {
    const kw = rawKw.trim().toLowerCase();
    if (kw.length < 4) continue;
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matches = bodyLower.match(new RegExp(`\\b${escaped}\\b`, 'g'));
    const count = matches ? matches.length : 0;
    const kwWordLen = kw.split(/\s+/).length;
    const density = (count * kwWordLen) / Math.max(1, totalWords);
    if (count >= 8 && density > 0.045) {
      return {
        isStuffed: true,
        offendingTerm: rawKw,
        detail: `Keyword "${rawKw}" appears ${count} times (${(density * 100).toFixed(1)}% density), exceeding natural writing limits.`,
      };
    }
  }

  // Check single non-stop word over-repetition
  const freq = new Map<string, number>();
  for (const w of cleanWords) {
    freq.set(w, (freq.get(w) || 0) + 1);
  }
  for (const [word, count] of freq.entries()) {
    const density = count / Math.max(1, totalWords);
    if (count >= 12 && density > 0.06) {
      return {
        isStuffed: true,
        offendingTerm: word,
        detail: `Term "${word}" repeated ${count} times (${(density * 100).toFixed(1)}% density), indicating unnatural keyword stuffing.`,
      };
    }
  }

  return { isStuffed: false, offendingTerm: null, detail: 'Natural keyword distribution.' };
}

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
  > & {
    keywords?: string[];
    internalLinks?: InternalLinkSuggestion[];
  },
  store: AutopilotStoreState,
  minQualityScore = 85
): QualityCheckResult {
  const combinedText = `${draft.title}\n${draft.excerpt}\n${draft.bodyMarkdown}`;
  const checks: QualityCheckResult['checks'] = [];
  const warnings: string[] = [];
  const blockingIssues: string[] = [];

  // 1. Source reliability & freshness (Pillar 1: max 15)
  const recognizedMediaDomains = new Set([
    'apnews.com', 'reuters.com', 'wsj.com', 'nytimes.com', 'washingtonpost.com',
    'cnbc.com', 'bloomberg.com', 'marketwatch.com', 'usatoday.com', 'pbs.org',
    'npr.org', 'abcnews.go.com', 'cbsnews.com', 'nbcnews.com', 'fortune.com',
    'bankrate.com', 'nerdwallet.com', 'consumerreports.org'
  ]);
  const hostMatches = (host: string, domain: string) =>
    host === domain || host.endsWith(`.${domain}`);
  const providerHosts = new Set<string>();
  if (draft.offerMeta) {
    for (const rawUrl of [draft.offerMeta.companyUrl, draft.offerMeta.offerLandingUrl]) {
      try { providerHosts.add(new URL(rawUrl).hostname.toLowerCase()); } catch { /* invalid offer URL is rejected elsewhere */ }
    }
  }
  const validSources = (draft.sourceReferences || []).filter((ref) => {
    try {
      const u = new URL(ref.url);
      if (u.protocol !== 'https:' || !ref.title.trim() || !ref.publisher.trim()) return false;
      const host = u.hostname.toLowerCase();
      const officialDomain = host === 'gov' || host.endsWith('.gov') ||
        host === 'finra.org' || host.endsWith('.finra.org') ||
        host === 'investor.gov' || host.endsWith('.investor.gov') ||
        host === 'naic.org' || host.endsWith('.naic.org');
      const recognizedMedia = [...recognizedMediaDomains].some((domain) => hostMatches(host, domain));
      const ownerProvidedPrimaryOfferSource = [...providerHosts].some((domain) => hostMatches(host, domain));
      return officialDomain || recognizedMedia || ownerProvidedPrimaryOfferSource;
    } catch {
      return false;
    }
  });
  const sourceReferences = draft.sourceReferences || [];
  // Every citation must independently pass the trust and URL checks; one good
  // primary source must not mask an untrusted secondary reference.
  const hasReliableSource =
    sourceReferences.length >= 1 && validSources.length === sourceReferences.length;
  checks.push({
    id: 'source-reliability',
    label: 'Source Reliability & Valid URLs',
    passed: hasReliableSource,
    detail: hasReliableSource
      ? `${validSources.length} verified HTTPS source reference(s) attached.`
      : 'One or more source references are missing, invalid, or outside the approved source domains.',
  });
  if (!hasReliableSource) {
    blockingIssues.push('Every cited source must use a valid HTTPS URL from an official or reputable recognized domain.');
  }

  // Validate publication dates on each citation. The article-level date is
  // metadata only and must never make an undated secondary citation appear verified.
  const nowMs = Date.now();
  const sourceDateResults = sourceReferences.map((ref) => {
    const publishedAt = typeof ref.publishedAt === 'string' ? ref.publishedAt.trim() : '';
    const publishedMs = publishedAt ? Date.parse(publishedAt) : Number.NaN;
    const ageDays = Number.isFinite(publishedMs)
      ? (nowMs - publishedMs) / (1000 * 60 * 60 * 24)
      : Number.NaN;
    return Number.isFinite(publishedMs) && ageDays >= 0 && ageDays <= 365;
  });
  const dateOk = sourceReferences.length > 0 && sourceDateResults.every(Boolean);
  const datedSourceCount = sourceDateResults.filter(Boolean).length;
  checks.push({
    id: 'date-freshness',
    label: 'Publication Date Verification',
    passed: dateOk,
    detail: dateOk
      ? `Publication dates verified for all ${datedSourceCount} cited source(s).`
      : `Publication dates verified for ${datedSourceCount} of ${sourceReferences.length} cited source(s); every citation must have a valid date within the last 12 months.`,
  });
  if (!dateOk) {
    blockingIssues.push('Every cited source must have a valid publication date within the last 12 months; missing, invalid, future, or stale dates block publication.');
    warnings.push('One or more source publication dates are not sufficiently verified for publication.');
  }
  const pillarResearch = (hasReliableSource ? 12 : 0) + (dateOk ? 3 : 0);

  // 2. Duplicate & Originality Check + Practical Value (Pillar 4: max 15)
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
    blockingIssues.push(`Too similar to existing article "${dup.duplicateOfTitle}".`);
  } else if (dup.similarityScore >= 0.45) {
    warnings.push(`Moderate topic overlap (${(dup.similarityScore * 100).toFixed(0)}%) with "${dup.duplicateOfTitle}".`);
  }

  const wordCount = draft.bodyMarkdown.trim().split(/\s+/).filter(Boolean).length;
  const hasBulletList = /^\s*[-*]\s+/m.test(draft.bodyMarkdown);
  const hasTable = /\|.+\|\s*\n\s*\|[\s:-]+\|/m.test(draft.bodyMarkdown);
  const hasIllustrativeExample = /\b(illustrative example|hypothetical example|for example|suppose a|step-by-step)\b/i.test(
    draft.bodyMarkdown
  );
  const practicalityPoints = wordCount >= 380 && (hasBulletList || hasTable || hasIllustrativeExample) ? 5 : hasBulletList ? 3 : 1;
  const dupPoints = !duplicateOk ? 0 : dup.similarityScore >= 0.45 ? 6 : 10;
  const pillarOriginality = dupPoints + practicalityPoints;

  // 3. SEO Optimization, Heading Hierarchy & Keyword Stuffing (Pillar 3: max 15)
  const headingAudit = extractMarkdownHeadingOutline(draft.title, draft.bodyMarkdown);
  const stuffingAudit = detectKeywordStuffing(draft.bodyMarkdown, draft.keywords);
  const seoTitleOk = draft.seoTitle.trim().length >= 20 && draft.seoTitle.trim().length <= 120;
  const seoDescOk = draft.seoDescription.trim().length >= 60 && draft.seoDescription.trim().length <= 320;
  const seoPassed = seoTitleOk && seoDescOk && headingAudit.isValid && !stuffingAudit.isStuffed;

  checks.push({
    id: 'seo-optimization',
    label: 'SEO Metadata, Heading Outline & Keyword Hygiene',
    passed: seoPassed,
    detail: `Title ${draft.seoTitle.trim().length}c, Meta ${draft.seoDescription.trim().length}c, H2s: ${headingAudit.h2Count}, H3s: ${headingAudit.h3Count}, ${stuffingAudit.detail}`,
  });
  if (stuffingAudit.isStuffed) {
    blockingIssues.push(stuffingAudit.detail);
  }
  if (!headingAudit.isValid) {
    warnings.push(...headingAudit.issues);
  }
  if (!seoTitleOk || !seoDescOk) {
    warnings.push('SEO title (20-120 chars) or meta description (60-320 chars) length needs refinement.');
  }

  const pillarSeo =
    (seoTitleOk ? 4 : 1) +
    (seoDescOk ? 4 : 1) +
    (headingAudit.isValid ? 4 : 1) +
    (!stuffingAudit.isStuffed ? 3 : 0);

  // 4. Search Intent & Topical Relevance (Pillar 2: max 15)
  const takeawayCount = draft.keyTakeaways?.length || 0;
  const hasGoodExcerpt = draft.excerpt.trim().length >= 25;
  const pillarIntent =
    (hasGoodExcerpt ? 5 : 2) +
    (headingAudit.h2Count >= 2 ? 5 : headingAudit.h2Count === 1 ? 3 : 1) +
    (takeawayCount >= 3 ? 5 : takeawayCount >= 1 ? 3 : 0);

  // 5. Readability & Structure (Pillar 5: max 15)
  const depthPoints = wordCount >= 380 ? 10 : wordCount >= 220 ? 3 : 1;
  const structureFormatPoints = headingAudit.h2Count >= 1 && (hasBulletList || headingAudit.h3Count >= 1) ? 5 : 2;
  const pillarReadability = depthPoints + structureFormatPoints;

  const hasStructure =
    wordCount >= 380 &&
    headingAudit.h2Count >= 1 &&
    (draft.faqs?.length || 0) >= 2 &&
    takeawayCount >= 3 &&
    seoTitleOk &&
    seoDescOk;
  checks.push({
    id: 'educational-depth',
    label: 'Originality, Structure & SEO Completeness',
    passed: hasStructure,
    detail: `${wordCount} words, ${draft.faqs?.length || 0} FAQs, ${takeawayCount} takeaways, SEO meta length ${draft.seoDescription.length} chars.`,
  });
  if (!hasStructure) {
    warnings.push('Article structure, word count (<380 words), FAQs, or SEO meta tags need enrichment.');
  }

  // 6. Financial Advice, Trustworthiness & Unsupported Claims (Pillar 6: max 15)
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
    blockingIssues.push(...matchedAdviceIssues);
  }

  const matchedClaimIssues: string[] = [];
  for (const rule of UNSUPPORTED_CLAIM_PATTERNS) {
    if (rule.pattern.test(combinedText)) {
      matchedClaimIssues.push(rule.reason);
    }
  }
  const ratesSafe = matchedClaimIssues.length === 0;
  checks.push({
    id: 'no-fabricated-rates',
    label: 'Unsupported Lender Rate / Demo Label Check',
    passed: ratesSafe,
    detail: ratesSafe
      ? 'No placeholder lender names or unsupported live rate quotes detected.'
      : matchedClaimIssues.join(' '),
  });
  if (!ratesSafe) {
    blockingIssues.push(...matchedClaimIssues);
  }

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
    warnings.push('Add a clear educational disclaimer and direct-provider verification reminder.');
  }

  const pillarSafety = (complianceOk ? 7 : 0) + (ratesSafe ? 4 : 0) + (hasEducationalCaveat ? 4 : 0);

  // 7. Completeness & Citations (Pillar 7: max 10)
  const faqCount = draft.faqs?.length || 0;
  if (faqCount < 2) {
    warnings.push('Add at least 2 consumer FAQs based on real search intent.');
  }
  const pillarCompleteness =
    (faqCount >= 2 ? 5 : faqCount === 1 ? 2 : 0) +
    (hasReliableSource ? (wordCount >= 380 ? 5 : 3) : 0);

  const pillarScores = [
    { id: 'research-accuracy', label: 'Research Accuracy & Source Reliability', score: pillarResearch, maxScore: 15 },
    { id: 'search-intent', label: 'Search Intent & Topical Relevance', score: pillarIntent, maxScore: 15 },
    { id: 'seo-optimization', label: 'SEO Optimization & Heading Outline', score: pillarSeo, maxScore: 15 },
    { id: 'originality-usefulness', label: 'Originality & Consumer Usefulness', score: pillarOriginality, maxScore: 15 },
    { id: 'readability-structure', label: 'Readability & Structure', score: pillarReadability, maxScore: 15 },
    { id: 'financial-safety', label: 'Financial Accuracy & Trustworthiness', score: pillarSafety, maxScore: 15 },
    { id: 'completeness-citations', label: 'Completeness & Citations', score: pillarCompleteness, maxScore: 10 },
  ];

  const rawSum = pillarScores.reduce((acc, p) => acc + p.score, 0);
  // If blocking compliance/citation issues exist, cap score strictly below the publishing floor
  const finalScore =
    blockingIssues.length > 0
      ? Math.min(minQualityScore - 15, Math.max(0, Math.round(rawSum)))
      : Math.max(0, Math.min(100, Math.round(rawSum)));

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
    pillarScores,
    warnings,
    blockingIssues,
  };
}

