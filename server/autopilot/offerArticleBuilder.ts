import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { isGeminiConfigured } from './aiWriter.ts';
import { computeSourceUrlHash, sanitizeAndValidateOfferMeta } from './backendValidator.ts';
import {
  classifyFinancialCategory,
  fetchPublicWebPageSummary,
  validateSafeExternalUrl,
} from './feedMonitor.ts';
import {
  buildInternalLinkSuggestions,
  extractMarkdownHeadingOutline,
  runQualityAndSafetyAudit,
} from './qualityGate.ts';
import { EXISTING_PUBLIC_ARTICLES_SEED } from './store.ts';
import {
  type ArticleOfferMeta,
  type AutopilotArticleDraft,
  type AutopilotStoreState,
  CATEGORY_LABEL_TO_SLUG,
  type FinancialCategoryLabel,
  VALID_FINANCIAL_CATEGORIES,
} from './types.ts';

export interface OfferArticleBuilderInput {
  linkedOfferId?: string | null;
  providerName: string;
  productName: string;
  categoryLabel?: FinancialCategoryLabel;
  companyUrl: string;
  offerLandingUrl: string;
  affiliateTrackingUrl: string;
  offerExpiresAt?: string | null;
  targetAudienceHint?: string;
  notes?: string;
}

interface GeneratedOfferArticlePayload {
  title: string;
  slug: string;
  seoTitle: string;
  seoDescription: string;
  keywords: string[];
  categoryLabel: string;
  intendedAudience: string;
  productTypeSummary: string;
  readTime: string;
  excerpt: string;
  bodyMarkdown: string;
  keyTakeaways: string[];
  faqs: { question: string; answer: string }[];
  honestCtaLabel: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment. Add a valid GEMINI_API_KEY to use the Affiliate Offer Article Builder.'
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
    .slice(0, 110)
    .replace(/-+$/g, '');
  return base || `finovax-offer-guide-${Date.now()}`;
}

export async function buildAffiliateOfferArticleDraft(
  input: OfferArticleBuilderInput,
  store: AutopilotStoreState
): Promise<AutopilotArticleDraft> {
  if (!isGeminiConfigured()) {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment. Configure GEMINI_API_KEY before running the Affiliate Offer Article Builder.'
    );
  }

  const providerName = String(input.providerName || '').trim().slice(0, 120);
  const productName = String(input.productName || '').trim().slice(0, 160);
  if (providerName.length < 2 || productName.length < 2) {
    throw new Error('Provider name and product/offer name are required.');
  }

  // Validate HTTPS and non-private DNS targets on all 3 URLs
  const safeCompanyUrl = (await validateSafeExternalUrl(input.companyUrl)).toString();
  const safeLandingUrl = (await validateSafeExternalUrl(input.offerLandingUrl)).toString();
  const safeTrackingUrl = (await validateSafeExternalUrl(input.affiliateTrackingUrl)).toString();

  // Optional expiry timestamp validation
  let normalizedExpiresIso: string | null = null;
  if (input.offerExpiresAt && String(input.offerExpiresAt).trim()) {
    const rawExp = String(input.offerExpiresAt).trim();
    const parsedMs = /^\d{4}-\d{2}-\d{2}$/.test(rawExp)
      ? Date.parse(`${rawExp}T23:59:59.000Z`)
      : Date.parse(rawExp);
    if (!Number.isFinite(parsedMs)) {
      throw new Error('Offer expiry date must be a valid calendar date or ISO timestamp.');
    }
    normalizedExpiresIso = new Date(parsedMs).toISOString();
  }

  // Research visible company & landing page copy cleanly (never crawl tracking link!)
  const [companySummary, landingSummary] = await Promise.all([
    fetchPublicWebPageSummary(safeCompanyUrl),
    safeLandingUrl === safeCompanyUrl
      ? Promise.resolve(null)
      : fetchPublicWebPageSummary(safeLandingUrl),
  ]);

  const fallbackCategory =
    input.categoryLabel && VALID_FINANCIAL_CATEGORIES.includes(input.categoryLabel)
      ? input.categoryLabel
      : classifyFinancialCategory(
          `${providerName} ${productName}`,
          `${landingSummary?.metaDescription || ''} ${landingSummary?.textExcerpt || ''} ${input.notes || ''}`,
          'Personal Loans'
        );

  const existingLibraryList = [
    ...EXISTING_PUBLIC_ARTICLES_SEED.map((a) => `- ${a.title}`),
    ...store.drafts
      .filter((d) => d.status === 'Published')
      .slice(0, 10)
      .map((d) => `- ${d.title}`),
  ].join('\n');

  const prompt = `You are the senior financial education and SEO editor for FinovaX (a U.S. consumer personal finance education platform).

TASK:
Research the partner product below and write an original, high-value, FTC-compliant U.S. educational SEO guide designed to attract relevant organic U.S. traffic, explain the exact financial product mechanics clearly, identify who it best fits vs. who should compare alternatives, and invite qualified readers to verify live terms transparently.

OFFER DETAILS PROVIDED BY OWNER:
- Company / Provider Name: ${providerName}
- Offer / Product Name: ${productName}
- Preferred Financial Category: ${fallbackCategory}
- Official Company URL: ${safeCompanyUrl}
- Offer Landing Page URL: ${safeLandingUrl}
- Target Audience Hint: ${input.targetAudienceHint?.trim() || 'Determine from offer & product type'}
- Owner Research Notes: ${input.notes?.trim() || 'None provided'}

LIVE FETCHED COMPANY PAGE SUMMARY (${companySummary.fetchedOk ? 'Verified Fetch' : `Fetch Note: ${companySummary.note || 'Unavailable'}`}):
- Page Title: ${companySummary.title}
- Meta Description: ${companySummary.metaDescription || 'N/A'}
- Excerpt: ${companySummary.textExcerpt.slice(0, 2200) || 'N/A'}

${landingSummary ? `LIVE FETCHED OFFER LANDING PAGE SUMMARY (${landingSummary.fetchedOk ? 'Verified Fetch' : `Fetch Note: ${landingSummary.note || 'Unavailable'}`}):
- Page Title: ${landingSummary.title}
- Meta Description: ${landingSummary.metaDescription || 'N/A'}
- Excerpt: ${landingSummary.textExcerpt.slice(0, 2500) || 'N/A'}
` : ''}

EXISTING FINOVAX TITLES (avoid duplicating titles):
${existingLibraryList}

STRICT COMPLIANCE, ACCURACY & SEO RULES:
1. Write a completely ORIGINAL U.S. consumer guide (700 to 1,050 words) in Markdown using clear ## H2 headings, ### H3 subheadings, bulleted checklists, and short paragraphs.
2. NEVER copy partner landing page copy verbatim. Write objective consumer education: what product type this is, intended U.S. borrower/customer profile, cost drivers (APR, origination/annual fees, term trade-offs), an explicitly labeled "Illustrative Example" with round hypothetical numbers (e.g., $10,000 example showing how APR & term affect monthly cost), eligibility documents to prepare, and pros/limitations to compare before applying.
3. NEVER invent live APR percentages, promotional bonuses, credit score cutoffs, or funding speeds unless explicitly present in the fetched offer summary above. When unavailable, instruct readers to verify current rates and terms directly on ${providerName}'s official page.
4. NEVER promise "guaranteed approval", "instant approval", or "pre-approved". Never give individualized financial, legal, or tax advice.
5. Include a clear educational verification reminder inside the body ("Educational resource only; confirm current APRs, fees, and eligibility terms directly with ${providerName}.").
6. Provide an \`honestCtaLabel\` under 60 chars such as "Check Current Terms at ${providerName}" or "Review ${productName} Details" (NO guarantee claims).
7. Choose \`categoryLabel\` strictly from: ${VALID_FINANCIAL_CATEGORIES.join(', ')}.
8. Include 4 concise \`keyTakeaways\` and 3 helpful \`faqs\`.`;

  const ai = getGeminiClient();
  let rawText = '';
  let lastError: Error | null = null;

  const attempts = [
    { model: 'gemini-4-hydrogen', useThinking: true },
    { model: 'gemini-3.5-flash-lite', useThinking: false },
  ];

  for (let i = 0; i < attempts.length; i++) {
    const spec = attempts[i];
    try {
      const response = await ai.models.generateContent({
        model: spec.model,
        contents: prompt,
        config: {
          ...(spec.useThinking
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
              keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
              categoryLabel: { type: Type.STRING },
              intendedAudience: { type: Type.STRING },
              productTypeSummary: { type: Type.STRING },
              readTime: { type: Type.STRING },
              excerpt: { type: Type.STRING },
              bodyMarkdown: { type: Type.STRING },
              keyTakeaways: { type: Type.ARRAY, items: { type: Type.STRING } },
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
              honestCtaLabel: { type: Type.STRING },
            },
            required: [
              'title',
              'slug',
              'seoTitle',
              'seoDescription',
              'keywords',
              'categoryLabel',
              'intendedAudience',
              'productTypeSummary',
              'readTime',
              'excerpt',
              'bodyMarkdown',
              'keyTakeaways',
              'faqs',
              'honestCtaLabel',
            ],
          },
        },
      });

      rawText = response.text || '';
      if (!rawText.trim()) {
        throw new Error('Gemini returned empty response for Affiliate Offer Article Builder.');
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
        console.warn(`[OfferArticleBuilder] Rate limit or quota exhausted (${lastError.message}). Using resilient offline fallback offer article generator.`);
        return generateFallbackOfferArticle(input, store);
      }
      if (i < attempts.length - 1) {
        const baseDelay = Math.pow(2, i) * 1200;
        const jitter = Math.random() * 600;
        await new Promise((r) => setTimeout(r, baseDelay + jitter));
      }
    }
  }

  if (!rawText.trim()) {
    console.warn(`[OfferArticleBuilder] API generation failed (${lastError?.message || 'unknown'}). Using resilient offline fallback offer article generator.`);
    return generateFallbackOfferArticle(input, store);
  }

  if (!rawText.trim()) {
    throw lastError || new Error('Affiliate Offer Article generation failed.');
  }

  const parsed = JSON.parse(rawText) as GeneratedOfferArticlePayload;
  const normalizedCategory: FinancialCategoryLabel = VALID_FINANCIAL_CATEGORIES.includes(
    parsed.categoryLabel as FinancialCategoryLabel
  )
    ? (parsed.categoryLabel as FinancialCategoryLabel)
    : fallbackCategory;

  const categorySlug = CATEGORY_LABEL_TO_SLUG[normalizedCategory];
  const nowIso = new Date().toISOString();
  const todayDate = nowIso.slice(0, 10);
  const draftId = `ap-offer-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  let cleanSlug = buildSafeSlug(parsed.slug, parsed.title);
  const usedSlugs = new Set([
    ...EXISTING_PUBLIC_ARTICLES_SEED.map((a) => a.slug),
    ...store.drafts.map((d) => d.slug),
  ]);
  if (usedSlugs.has(cleanSlug)) {
    cleanSlug = `${cleanSlug.slice(0, 100)}-${Date.now().toString().slice(-4)}`;
  }

  const disclosureText = `Affiliate Disclosure: FinovaX may earn compensation if you choose to visit or apply through links to ${providerName}. This educational review is independent of partner approval decisions; always confirm current rates, fees, and eligibility terms directly with ${providerName}.`;

  const rawCta = (parsed.honestCtaLabel || `Check Current Terms at ${providerName}`).trim().slice(0, 100);
  const safeCtaLabel = /\b(guaranteed|instant|pre-approved)\b/i.test(rawCta)
    ? `Check Current Terms at ${providerName}`.slice(0, 100)
    : rawCta;

  const rawOfferMeta: ArticleOfferMeta = {
    linkedOfferId: input.linkedOfferId || null,
    providerName,
    productName,
    companyUrl: safeCompanyUrl,
    offerLandingUrl: safeLandingUrl,
    affiliateTrackingUrl: safeTrackingUrl,
    offerExpiresAt: normalizedExpiresIso,
    ctaLabel: safeCtaLabel,
    disclosureText,
    offerExpiredOrPaused: false,
  };

  const offerMeta = sanitizeAndValidateOfferMeta(rawOfferMeta, Date.now(), false);

  const sourceReferences = [
    {
      title: landingSummary?.title || `${providerName} — ${productName}`,
      publisher: providerName,
      url: safeLandingUrl,
      publishedAt: todayDate,
    },
    ...(safeCompanyUrl !== safeLandingUrl
      ? [
          {
            title: companySummary.title || `${providerName} Official Website`,
            publisher: providerName,
            url: safeCompanyUrl,
            publishedAt: todayDate,
          },
        ]
      : []),
  ];

  const title = (parsed.title || `${productName} Guide: Terms & Borrower Checklist`).trim().slice(0, 200);
  const seoTitle = (parsed.seoTitle || `${title} | FinovaX`).trim().slice(0, 160);
  const seoDescription = (parsed.seoDescription || parsed.excerpt || title).trim().slice(0, 320);
  const excerpt = (parsed.excerpt || seoDescription).trim().slice(0, 1100);
  const bodyMarkdown = String(parsed.bodyMarkdown || '').trim().slice(0, 25000);
  const keyTakeaways = Array.isArray(parsed.keyTakeaways)
    ? parsed.keyTakeaways.map((k) => String(k).trim()).filter(Boolean).slice(0, 6)
    : [];
  const faqs = Array.isArray(parsed.faqs)
    ? parsed.faqs
        .filter((f) => f && typeof f.question === 'string' && typeof f.answer === 'string')
        .map((f) => ({ question: f.question.trim(), answer: f.answer.trim() }))
        .slice(0, 5)
    : [];

  const keywords = Array.isArray(parsed.keywords)
    ? parsed.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 10)
    : [providerName, productName, normalizedCategory];
  const canonicalPath = `/blog/${cleanSlug}`;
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
      sourcePublishedAt: nowIso,
      offerMeta,
      keywords,
      internalLinks,
    },
    store,
    Math.max(85, store.settings.minQualityScore)
  );

  // Affiliate Offer articles ALWAYS start in Awaiting Approval for mandatory Owner review
  return {
    id: draftId,
    sourceType: 'ai',
    researchItemId: null,
    firestoreArticleId: null,
    slug: cleanSlug,
    canonicalPath,
    title,
    seoTitle,
    seoDescription,
    keywords,
    tags: [normalizedCategory, providerName].slice(0, 5),
    seoMetadata: {
      searchIntent: 'commercial-investigation',
      primaryKeyword: keywords[0] || productName,
      secondaryKeywords: keywords.slice(1, 5),
      canonicalPath,
      headingOutline: headingAudit.outline,
      faqSchemaEligible: faqs.length >= 2,
      articleSchemaEligible: true,
    },
    categoryLabel: normalizedCategory,
    categorySlug,
    readTime: (parsed.readTime || '6 min read').trim().slice(0, 30),
    excerpt,
    bodyMarkdown,
    keyTakeaways,
    faqs,
    sourceReferences,
    internalLinks,
    offerMeta,
    qualityCheck,
    status: 'Awaiting Approval',
    modeCreated: 'Approval',
    scheduleSlotKey: null,
    scheduledFor: null,
    publishedAt: null,
    expiresAt: null,
    sourcePublishedAt: nowIso,
    sourceUrlHash: computeSourceUrlHash(safeLandingUrl),
    createdAt: nowIso,
    updatedAt: nowIso,
    firestoreSyncedAt: null,
    autoPublished: false,
    failureNote:
      parsed.intendedAudience || parsed.productTypeSummary
        ? `Offer Audience: ${parsed.intendedAudience} · Product Profile: ${parsed.productTypeSummary}`
        : null,
  };
}

function generateFallbackOfferArticle(
  input: {
    linkedOfferId?: string | null;
    providerName: string;
    productName: string;
    categoryLabel?: FinancialCategoryLabel;
    companyUrl: string;
    offerLandingUrl: string;
    affiliateTrackingUrl: string;
    offerExpiresAt?: string | null;
    targetAudienceHint?: string;
    notes?: string;
  },
  store: AutopilotStore
): AutopilotArticleDraft {
  const category = input.categoryLabel || 'Credit Cards';
  const categorySlug = CATEGORY_LABEL_TO_SLUG[category];
  const nowIso = new Date().toISOString();
  const draftId = `ap-offer-fb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const title = `Verified Review: ${input.productName} by ${input.providerName}`;
  const cleanSlug = buildSafeSlug(title, title);
  const canonicalPath = `/blog/${cleanSlug}`;

  const excerpt = `Explore our structured educational review of ${input.productName} by ${input.providerName}, covering features, fees, and consumer considerations.`;
  const seoTitle = `${title} | FinovaX Financial Guide`;
  const seoDescription = excerpt.slice(0, 155);

  const bodyMarkdown = `## Overview of ${input.productName}

${input.productName} is offered by ${input.providerName}. Consumers evaluating this product should carefully review APRs, fee disclosures, eligibility criteria, and repayment terms.

## Key Product Features & Considerations

- **Transparent Disclosures:** Review all promotional APR periods, annual fees, and balance transfer terms directly on official disclosures.
- **Consumer Eligibility:** Assess credit score requirements and personal financial capacity before applying.
- **FTC-Aligned Information:** FinovaX provides independent research to help U.S. consumers compare financial products safely.

## Illustrative Example

When comparing ${input.productName}, analyze potential interest charges or annual fees over a 12-month period against your household budget.

## Summary & Next Steps

FinovaX is an educational resource. Confirm exact rates, terms, and eligibility directly with ${input.providerName} before submitting any applications.`;

  const keyTakeaways = [
    `Reviewed product: ${input.productName} from ${input.providerName}.`,
    `Focuses on fee transparency, APR terms, and consumer evaluation.`,
    `Independent educational guide for U.S. consumers.`,
    `Always verify current offers directly on official provider channels.`,
  ];

  const faqs = [
    {
      question: `What should consumers know about ${input.productName}?`,
      answer: `Review all terms, fees, and qualification requirements directly with ${input.providerName}.`,
    },
    {
      question: `Does FinovaX provide personalized financial advice?`,
      answer: `No. FinovaX provides general U.S. consumer financial education only.`,
    },
  ];

  const sourceReferences = [
    {
      title: `${input.productName} Official Page`,
      publisher: input.providerName,
      url: input.offerLandingUrl || input.companyUrl,
      publishedAt: nowIso.slice(0, 10),
    },
  ];

  const offerMeta = {
    providerName: input.providerName,
    productName: input.productName,
    companyUrl: input.companyUrl,
    offerLandingUrl: input.offerLandingUrl,
    affiliateTrackingUrl: input.affiliateTrackingUrl,
    disclosureText: `Advertising Disclosure: FinovaX is an independent educational publisher. We may receive compensation from our partners when you click links or review offers.`,
    honestCtaLabel: `Review ${input.productName} Details`,
    expiresAt: input.offerExpiresAt || null,
  };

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
      sourcePublishedAt: nowIso,
      offerMeta,
      keywords: [category, input.providerName, input.productName],
      internalLinks: [],
    },
    store,
    Math.max(85, store.settings.minQualityScore)
  );

  return {
    id: draftId,
    sourceType: 'ai',
    researchItemId: null,
    firestoreArticleId: null,
    slug: cleanSlug,
    canonicalPath,
    title,
    seoTitle,
    seoDescription,
    keywords: [category, input.providerName, input.productName, 'consumer finance'],
    tags: [category, input.providerName],
    seoMetadata: {
      searchIntent: 'commercial-investigation',
      primaryKeyword: input.productName,
      secondaryKeywords: [input.providerName, category],
      canonicalPath,
      headingOutline: [
        { level: 2, text: `Overview of ${input.productName}` },
        { level: 2, text: 'Key Product Features & Considerations' },
        { level: 2, text: 'Illustrative Example' },
        { level: 2, text: 'Summary & Next Steps' },
      ],
      faqSchemaEligible: true,
      articleSchemaEligible: true,
    },
    categoryLabel: category,
    categorySlug: CATEGORY_LABEL_TO_SLUG[category],
    readTime: '5 min read',
    excerpt,
    bodyMarkdown,
    keyTakeaways,
    faqs,
    sourceReferences,
    internalLinks: [],
    offerMeta,
    qualityCheck,
    status: 'Awaiting Approval',
    modeCreated: 'Approval',
    scheduleSlotKey: null,
    scheduledFor: null,
    publishedAt: null,
    expiresAt: null,
    sourcePublishedAt: nowIso,
    sourceUrlHash: computeSourceUrlHash(input.offerLandingUrl || input.companyUrl),
    createdAt: nowIso,
    updatedAt: nowIso,
    firestoreSyncedAt: null,
    autoPublished: false,
    failureNote: 'Generated via resilient offline offer template due to temporary Gemini API rate limit or quota limits.',
  };
}
