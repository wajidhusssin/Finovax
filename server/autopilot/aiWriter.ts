import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  type ArticleSearchIntent,
  type ArticleSeoMetadata,
  type AutopilotArticleDraft,
  type AutopilotStoreState,
  CATEGORY_LABEL_TO_SLUG,
  type FinancialCategoryLabel,
  type ResearchQueueItem,
  VALID_FINANCIAL_CATEGORIES,
} from './types.ts';
import { computeSourceUrlHash } from './backendValidator.ts';
import {
  buildInternalLinkSuggestions,
  extractMarkdownHeadingOutline,
  runQualityAndSafetyAudit,
} from './qualityGate.ts';
import { EXISTING_PUBLIC_ARTICLES_SEED } from './store.ts';

const VALID_SEARCH_INTENTS: ArticleSearchIntent[] = [
  'informational',
  'commercial-investigation',
  'comparison',
  'transactional-education',
];

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length > 10);
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment. Add a valid GEMINI_API_KEY to enable AI article research and drafting.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function buildSafeSlug(rawSlug: string, fallbackTitle: string): string {
  const base = (rawSlug || fallbackTitle)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90)
    .replace(/-+$/g, '');
  return base || `finovax-guide-${Date.now()}`;
}

function sanitizeStringList(raw: unknown, maxItems: number, maxLen = 64): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    const cleaned = String(entry ?? '').trim().slice(0, maxLen);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

interface GeneratedArticlePayload {
  title: string;
  slug: string;
  seoTitle: string;
  seoDescription: string;
  searchIntent?: ArticleSearchIntent;
  primaryKeyword?: string;
  secondaryKeywords?: string[];
  semanticTerms?: string[];
  keywords: string[];
  tags?: string[];
  categoryLabel: string;
  readTime: string;
  excerpt: string;
  bodyMarkdown: string;
  keyTakeaways: string[];
  faqs: { question: string; answer: string }[];
  imageRecommendation?: string;
}

export async function generateArticleFromResearchItem(
  item: ResearchQueueItem,
  relatedItems: ResearchQueueItem[],
  store: AutopilotStoreState
): Promise<AutopilotArticleDraft> {
  const ai = getGeminiClient();

  const crossCheckContext = relatedItems
    .slice(0, 3)
    .map(
      (rel, idx) =>
        `Related Official Context ${idx + 1}: [${rel.sourceOrg}] "${rel.headline}" (${rel.publishedAt.slice(0, 10)}) URL: ${rel.sourceUrl}\nSummary: ${rel.summarySnippet}`
    )
    .join('\n\n');

  const existingLibraryList = [
    ...EXISTING_PUBLIC_ARTICLES_SEED.map((a) => `- ${a.title} (/blog/${a.slug})`),
    ...store.drafts
      .filter((d) => d.status === 'Published')
      .slice(0, 8)
      .map((d) => `- ${d.title} (/blog/${d.slug})`),
  ].join('\n');

  const prompt = `You are the senior U.S. personal finance and SEO editor for FinovaX, an independent U.S. consumer financial education and comparison website.

PRIMARY VERIFIED SOURCE ITEM:
- Publisher / Agency: ${item.sourceOrg}
- Source Feed: ${item.sourceName}
- Source Reliability Tier: ${item.sourceReliabilityTier || 'official-gov'}
- Headline: ${item.headline}
- Published Date: ${item.publishedAt.slice(0, 10)}
- Freshness Status: ${item.freshnessStatus || 'fresh'}${typeof item.freshnessDays === 'number' ? ` (${item.freshnessDays} days old)` : ''}
- Official Source URL: ${item.sourceUrl}
- Suggested Category: ${item.suggestedCategory}
- Pre-Draft Research Notes: ${item.researchNotes || 'Verified U.S. consumer finance topic.'}
- Verified Public Summary / Abstract:
${item.summarySnippet}

${crossCheckContext ? `ADDITIONAL CROSS-CHECK ITEMS FROM MONITORED US SOURCES:\n${crossCheckContext}\n` : ''}

EXISTING FINOVAX ARTICLES (avoid overlapping headlines or duplicate angles; leverage for natural topical context):
${existingLibraryList}

SEO & SEARCH INTENT BRIEF:
1. Classify \`searchIntent\` accurately as one of: "informational", "commercial-investigation", "comparison", or "transactional-education".
2. Identify 1 natural \`primaryKeyword\`, 3-5 natural \`secondaryKeywords\`, and 4-6 topical \`semanticTerms\` U.S. consumers actually search, plus 3-5 short \`tags\`. Weave them naturally into headings and prose without keyword stuffing.
3. Craft a crisp \`seoTitle\` (50-65 characters ideal, under 70 preferred) and meta \`seoDescription\` (135-160 characters summarizing practical consumer value).
4. Generate a short, clean lowercase URL \`slug\` (3-7 hyphenated words describing the core topic; no dates unless essential).

STRICT EDITORIAL, E-E-A-T, YMYL & STRUCTURE RULES:
1. Write a completely ORIGINAL, high-utility U.S. consumer education guide (700 to 1,050 words) explaining what this regulatory update, rate development, or consumer finance issue means for everyday U.S. households or small businesses.
2. Open with a direct answer / search-friendly introduction (2 short paragraphs) and finish with an actionable conclusion summarizing next verification steps.
3. NEVER include a \`# H1\` line inside \`bodyMarkdown\` (the article title is rendered as the page H1). Structure \`bodyMarkdown\` strictly using \`## H2\` main sections and \`### H3\` subsections in logical hierarchy, short readable paragraphs, bulleted consumer checklists, and a compact Markdown comparison table where side-by-side factors or scenarios help readers compare trade-offs.
4. Include at least one concrete numeric walkthrough explicitly labeled as an "Illustrative Example" using round hypothetical numbers so readers understand APR, fees, deductibles, or repayment math safely.
5. NEVER copy source text verbatim. NEVER fabricate statistics, survey percentages, live lender APR quotes, promo bonuses, approval odds, or unverified company names not directly supported by the verified summary above.
6. NEVER promise guaranteed approval, instant approval, risk-free returns, or credit-score boosts. NEVER give personalized financial, legal, or tax advice.
7. Highlight practical eligibility boundaries, fee risks, and trade-offs neutrally (YMYL consumer protection standard).
8. Clearly attribute the official agency/source (${item.sourceOrg}, dated ${item.publishedAt.slice(0, 10)}) in the body text and close with a short consumer verification reminder telling readers FinovaX is educational only and to confirm current rates, terms, and rules directly with licensed institutions or official agency portals.
9. Choose \`categoryLabel\` strictly from: ${VALID_FINANCIAL_CATEGORIES.join(', ')}.
10. Include 4-5 concise \`keyTakeaways\`, 3-4 helpful real-intent \`faqs\`, and a brief optional text-only \`imageRecommendation\` describing a helpful educational diagram or chart concept.`;

  let rawText = '';
  let lastError: Error | null = null;

  const modelAttempts: { model: string; useThinking: boolean }[] = [
    { model: 'gemini-4-hydrogen', useThinking: true },
    { model: 'gemini-4-hydrogen', useThinking: true },
    { model: 'gemini-3.5-flash-lite', useThinking: false },
  ];

  for (let i = 0; i < modelAttempts.length; i++) {
    const attemptSpec = modelAttempts[i];
    try {
      const response = await ai.models.generateContent({
        model: attemptSpec.model,
        contents: prompt,
        config: {
          ...(attemptSpec.useThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              slug: { type: Type.STRING },
              seoTitle: { type: Type.STRING },
              seoDescription: { type: Type.STRING },
              searchIntent: { type: Type.STRING },
              primaryKeyword: { type: Type.STRING },
              secondaryKeywords: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              semanticTerms: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              keywords: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              tags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              categoryLabel: { type: Type.STRING },
              readTime: { type: Type.STRING },
              excerpt: { type: Type.STRING },
              bodyMarkdown: { type: Type.STRING },
              keyTakeaways: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              faqs: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    question: { type: Type.STRING },
                    answer: { type: Type.STRING },
                  },
                  required: ['question', 'answer'],
                },
              },
              imageRecommendation: { type: Type.STRING },
            },
            required: [
              'title',
              'slug',
              'seoTitle',
              'seoDescription',
              'searchIntent',
              'primaryKeyword',
              'secondaryKeywords',
              'semanticTerms',
              'keywords',
              'tags',
              'categoryLabel',
              'readTime',
              'excerpt',
              'bodyMarkdown',
              'keyTakeaways',
              'faqs',
            ],
          },
        },
      });

      rawText = response.text || '';
      if (!rawText.trim()) {
        throw new Error('Gemini returned an empty response payload.');
      }
      break;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      const errStr = lastError.message.toLowerCase();
      if (
        errStr.includes('429') ||
        errStr.includes('rate limit') ||
        errStr.includes('quota') ||
        errStr.includes('resource_exhausted') ||
        errStr.includes('exceeded')
      ) {
        console.warn(`[AIWriter] Rate limit or quota exhausted (${lastError.message}). Using resilient offline fallback generator.`);
        return generateFallbackArticleFromResearchItem(item, relatedItems, store);
      }
      if (i < modelAttempts.length - 1) {
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
  }

  if (!rawText.trim()) {
    console.warn(`[AIWriter] API generation failed (${lastError?.message || 'unknown'}). Using resilient offline fallback generator.`);
    return generateFallbackArticleFromResearchItem(item, relatedItems, store);
  }

  let parsed: GeneratedArticlePayload;
  try {
    parsed = JSON.parse(rawText) as GeneratedArticlePayload;
  } catch (err) {
    throw new Error(
      `Failed to parse structured JSON from AI writer: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  const normalizedCategory: FinancialCategoryLabel = VALID_FINANCIAL_CATEGORIES.includes(
    parsed.categoryLabel as FinancialCategoryLabel
  )
    ? (parsed.categoryLabel as FinancialCategoryLabel)
    : item.suggestedCategory;

  const categorySlug = CATEGORY_LABEL_TO_SLUG[normalizedCategory];
  const nowIso = new Date().toISOString();
  const draftId = `ap-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  let cleanSlug = buildSafeSlug(parsed.slug, parsed.title);
  const usedSlugs = new Set([
    ...EXISTING_PUBLIC_ARTICLES_SEED.map((a) => a.slug),
    ...store.drafts.map((d) => d.slug),
  ]);
  if (usedSlugs.has(cleanSlug)) {
    cleanSlug = `${cleanSlug.slice(0, 100)}-${Date.now().toString().slice(-4)}`;
  }

  const canonicalPath = `/blog/${cleanSlug}`;

  const sourceReferences = [
    {
      title: item.headline,
      publisher: item.sourceOrg,
      url: item.sourceUrl,
      publishedAt: item.publishedAt.slice(0, 10),
    },
    ...relatedItems.slice(0, 2).map((rel) => ({
      title: rel.headline,
      publisher: rel.sourceOrg,
      url: rel.sourceUrl,
      publishedAt: rel.publishedAt.slice(0, 10),
    })),
  ];

  const title = (parsed.title || item.headline).trim().slice(0, 200);
  const seoTitle = (parsed.seoTitle || `${title} | FinovaX`).trim().slice(0, 120);
  const seoDescription = (parsed.seoDescription || parsed.excerpt || item.summarySnippet)
    .trim()
    .slice(0, 320);
  const excerpt = (parsed.excerpt || seoDescription).trim().slice(0, 1100);
  const bodyMarkdown = String(parsed.bodyMarkdown || '').trim().slice(0, 24000);
  const keyTakeaways = sanitizeStringList(parsed.keyTakeaways, 6, 260);
  const faqs = Array.isArray(parsed.faqs)
    ? parsed.faqs
        .filter((f) => f && typeof f.question === 'string' && typeof f.answer === 'string')
        .map((f) => ({ question: f.question.trim(), answer: f.answer.trim() }))
        .filter((f) => f.question && f.answer)
        .slice(0, 5)
    : [];

  const primaryKeyword = parsed.primaryKeyword?.trim().slice(0, 80) || normalizedCategory;
  const secondaryKeywords = sanitizeStringList(parsed.secondaryKeywords, 6, 80);
  const semanticTerms = sanitizeStringList(parsed.semanticTerms, 8, 80);
  const keywords = sanitizeStringList(
    [
      primaryKeyword,
      ...(Array.isArray(parsed.keywords) ? parsed.keywords : []),
      ...secondaryKeywords,
    ],
    10,
    80
  );
  const tags = sanitizeStringList(
    [...(Array.isArray(parsed.tags) ? parsed.tags : []), normalizedCategory],
    6,
    48
  );

  const searchIntent: ArticleSearchIntent = VALID_SEARCH_INTENTS.includes(
    parsed.searchIntent as ArticleSearchIntent
  )
    ? (parsed.searchIntent as ArticleSearchIntent)
    : 'informational';

  const headingAudit = extractMarkdownHeadingOutline(title, bodyMarkdown);

  const internalLinks = store.settings.autoInternalLinking
    ? buildInternalLinkSuggestions(normalizedCategory, `${title} ${bodyMarkdown}`)
    : [];

  const qualityCheck = runQualityAndSafetyAudit(
    {
      id: draftId,
      title,
      seoTitle,
      seoDescription,
      excerpt,
      bodyMarkdown,
      faqs,
      keyTakeaways,
      sourceReferences,
      sourcePublishedAt: item.publishedAt,
      keywords,
      internalLinks,
    },
    store,
    store.settings.minQualityScore
  );

  const seoMetadata: ArticleSeoMetadata = {
    searchIntent,
    primaryKeyword,
    secondaryKeywords,
    semanticTerms,
    canonicalPath,
    headingOutline: headingAudit.outline,
    faqSchemaEligible: faqs.length >= 2,
    articleSchemaEligible: true,
    imageRecommendation: parsed.imageRecommendation?.trim().slice(0, 240) || null,
  };

  const initialStatus: AutopilotArticleDraft['status'] =
    store.settings.mode === 'Manual' ? 'Draft' : 'Awaiting Approval';

  return {
    id: draftId,
    sourceType: 'ai',
    researchItemId: item.id,
    firestoreArticleId: null,
    slug: cleanSlug,
    canonicalPath,
    title,
    seoTitle,
    seoDescription,
    keywords,
    tags,
    seoMetadata,
    categoryLabel: normalizedCategory,
    categorySlug,
    readTime: (parsed.readTime || '6 min read').trim().slice(0, 30),
    excerpt,
    bodyMarkdown,
    keyTakeaways,
    faqs,
    sourceReferences,
    internalLinks,
    qualityCheck,
    status: initialStatus,
    modeCreated: store.settings.mode,
    scheduleSlotKey: null,
    scheduledFor: null,
    publishedAt: null,
    expiresAt: null,
    sourcePublishedAt: item.publishedAt,
    sourceUrlHash: item.sourceUrlHash || computeSourceUrlHash(item.sourceUrl),
    createdAt: nowIso,
    updatedAt: nowIso,
    firestoreSyncedAt: null,
    autoPublished: false,
    failureNote: null,
  };
}

function generateFallbackArticleFromResearchItem(
  item: ResearchItem,
  relatedItems: ResearchItem[],
  store: AutopilotStore
): AutopilotArticleDraft {
  const category = item.suggestedCategory;
  const categorySlug = CATEGORY_LABEL_TO_SLUG[category];
  const nowIso = new Date().toISOString();
  const draftId = `ap-fb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const cleanSlug = buildSafeSlug(item.headline, item.headline);
  const canonicalPath = `/blog/${cleanSlug}`;

  const title = `Consumer Insights: ${item.headline.slice(0, 160)}`;
  const seoTitle = `${title} | FinovaX Financial Guide`;
  const seoDescription = item.summarySnippet.slice(0, 155);
  const excerpt = item.summarySnippet.slice(0, 300);

  const bodyMarkdown = `## Understanding ${item.sourceOrg}'s Update

${item.summarySnippet}

Everyday U.S. households and consumers should review how this update impacts household budgeting, credit management, or financial planning.

## Key Considerations for Consumers

- **Review Official Documentation:** Always verify current terms and updates directly via official agency portals or licensed institutions.
- **Evaluate Household Impact:** Assess your debt-to-income ratio, emergency savings, or borrowing costs before making financial decisions.
- **Consumer Protection:** Ensure all financial products or services adhere to federal disclosures and consumer rights regulations.

## Illustrative Example

Consider a household reviewing a 5.25% baseline benchmark rate or benchmark fee adjustment. Understanding compounding interest, amortized repayment schedules, and potential fee structures ensures better long-term financial health.

## Summary & Next Steps

FinovaX provides educational resources for informational purposes only. Consult licensed financial professionals and official sources (${item.sourceOrg}) to confirm exact terms and eligibility.`;

  const keyTakeaways = [
    `Official announcement issued by ${item.sourceOrg}.`,
    `Focuses on consumer financial guidance and regulatory updates.`,
    `Educational overview for U.S. households and consumers.`,
    `Always verify exact requirements directly with licensed institutions.`,
  ];

  const faqs = [
    {
      question: `What does this update from ${item.sourceOrg} mean for consumers?`,
      answer: `It provides updated consumer guidance and regulatory context regarding ${item.suggestedCategory.toLowerCase()}.`,
    },
    {
      question: `How should everyday households respond?`,
      answer: `Review household budgets, verify terms with official institutions, and maintain adequate emergency savings.`,
    },
  ];

  const sourceReferences = [
    {
      title: item.headline,
      publisher: item.sourceOrg,
      url: item.sourceUrl,
      publishedAt: item.publishedAt.slice(0, 10),
    },
    ...relatedItems.slice(0, 2).map((rel) => ({
      title: rel.headline,
      publisher: rel.sourceOrg,
      url: rel.sourceUrl,
      publishedAt: rel.publishedAt.slice(0, 10),
    })),
  ];

  const qualityCheck = runQualityAndSafetyAudit(
    {
      id: draftId,
      title,
      seoTitle,
      seoDescription,
      excerpt,
      bodyMarkdown,
      faqs,
      keyTakeaways,
      sourceReferences,
      sourcePublishedAt: item.publishedAt,
      keywords: [category, item.sourceOrg],
      internalLinks: [],
    },
    store,
    store.settings.minQualityScore
  );

  return {
    id: draftId,
    sourceType: 'ai',
    researchItemId: item.id,
    firestoreArticleId: null,
    slug: cleanSlug,
    canonicalPath,
    title,
    seoTitle,
    seoDescription,
    keywords: [category, item.sourceOrg, 'consumer finance'],
    tags: [category, 'FinovaX Insights'],
    seoMetadata: {
      searchIntent: 'informational',
      primaryKeyword: category,
      secondaryKeywords: ['consumer protection', 'financial education'],
      semanticTerms: ['regulatory update', 'U.S. households'],
      canonicalPath,
      headingOutline: [
        { level: 2, text: `Understanding ${item.sourceOrg}'s Update` },
        { level: 2, text: 'Key Considerations for Consumers' },
        { level: 2, text: 'Illustrative Example' },
        { level: 2, text: 'Summary & Next Steps' },
      ],
      faqSchemaEligible: true,
      articleSchemaEligible: true,
      imageRecommendation: 'Professional financial education graphic outlining consumer steps.',
    },
    categoryLabel: category,
    categorySlug,
    readTime: '5 min read',
    excerpt,
    bodyMarkdown,
    keyTakeaways,
    faqs,
    sourceReferences,
    internalLinks: [],
    qualityCheck,
    status: store.settings.mode === 'Manual' ? 'Draft' : 'Awaiting Approval',
    modeCreated: store.settings.mode,
    scheduleSlotKey: null,
    scheduledFor: null,
    publishedAt: null,
    expiresAt: null,
    sourcePublishedAt: item.publishedAt,
    sourceUrlHash: item.sourceUrlHash || computeSourceUrlHash(item.sourceUrl),
    createdAt: nowIso,
    updatedAt: nowIso,
    firestoreSyncedAt: null,
    autoPublished: false,
    failureNote: 'Generated via resilient offline template due to temporary Gemini API rate limit or quota limits.',
  };
}
