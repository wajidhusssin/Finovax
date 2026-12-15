import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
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
  runQualityAndSafetyAudit,
} from './qualityGate.ts';
import { EXISTING_PUBLIC_ARTICLES_SEED } from './store.ts';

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
    .slice(0, 110)
    .replace(/-+$/g, '');
  return base || `finovax-guide-${Date.now()}`;
}

interface GeneratedArticlePayload {
  title: string;
  slug: string;
  seoTitle: string;
  seoDescription: string;
  keywords: string[];
  categoryLabel: string;
  readTime: string;
  excerpt: string;
  bodyMarkdown: string;
  keyTakeaways: string[];
  faqs: { question: string; answer: string }[];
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

  const prompt = `You are the senior financial education editor for FinovaX, a U.S. personal finance education and comparison website.

PRIMARY VERIFIED SOURCE ITEM:
- Publisher / Agency: ${item.sourceOrg}
- Source Feed: ${item.sourceName}
- Headline: ${item.headline}
- Published Date: ${item.publishedAt.slice(0, 10)}
- Official Source URL: ${item.sourceUrl}
- Suggested Category: ${item.suggestedCategory}
- Verified Public Summary / Abstract:
${item.summarySnippet}

${crossCheckContext ? `ADDITIONAL CROSS-CHECK ITEMS FROM MONITORED US SOURCES:\n${crossCheckContext}\n` : ''}

EXISTING FINOVAX ARTICLES (for internal linking context and to ensure 100% original topic angle):
${existingLibraryList}

STRICT EDITORIAL, LEGAL, AND FACTUAL RULES:
1. Write a completely ORIGINAL, plain-English U.S. consumer education article (650 to 1,050 words) explaining what this official update, regulation, trend, or consumer issue means for everyday U.S. households or small businesses.
2. NEVER copy or lightly paraphrase the source notice. Synthesize practical educational explanations, clear examples (explicitly labeled as "illustrative example" with round numbers when explaining math/mechanics), consumer checklists, and practical next steps.
3. NEVER fabricate statistics, survey percentages, lender APR quotes, approval odds, company names, or third-party citations not directly supported by the Verified Public Summary above.
4. NEVER give personalized financial, legal, or tax advice, and NEVER promise loan approval, specific savings, or investment returns.
5. Clearly attribute the official agency/source (${item.sourceOrg}, dated ${item.publishedAt.slice(0, 10)}) in the body text and include a short consumer verification reminder at the end telling readers to verify current terms directly with licensed institutions or official agency pages.
6. Format \`bodyMarkdown\` cleanly with ## H2 headings, ### H3 subheadings where helpful, short readable paragraphs, and bulleted checklists.
7. Choose \`categoryLabel\` strictly from this exact list: ${VALID_FINANCIAL_CATEGORIES.join(', ')}.
8. Include 4–5 concise \`keyTakeaways\` and 3 helpful plain-English \`faqs\`.`;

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
              keywords: {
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
            },
            required: [
              'title',
              'slug',
              'seoTitle',
              'seoDescription',
              'keywords',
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
      if (i < modelAttempts.length - 1) {
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
  }

  if (!rawText.trim()) {
    throw lastError || new Error('AI article generation failed.');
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

  const internalLinks = store.settings.autoInternalLinking
    ? buildInternalLinkSuggestions(normalizedCategory, `${parsed.title} ${parsed.bodyMarkdown}`)
    : [];

  const title = (parsed.title || item.headline).trim().slice(0, 200);
  const seoTitle = (parsed.seoTitle || `${title} | FinovaX`).trim().slice(0, 120);
  const seoDescription = (parsed.seoDescription || parsed.excerpt || item.summarySnippet)
    .trim()
    .slice(0, 320);
  const excerpt = (parsed.excerpt || seoDescription).trim().slice(0, 1100);
  const bodyMarkdown = String(parsed.bodyMarkdown || '').trim().slice(0, 24000);
  const keyTakeaways = Array.isArray(parsed.keyTakeaways)
    ? parsed.keyTakeaways.map((k) => String(k).trim()).filter(Boolean).slice(0, 6)
    : [];
  const faqs = Array.isArray(parsed.faqs)
    ? parsed.faqs
        .filter((f) => f && typeof f.question === 'string' && typeof f.answer === 'string')
        .map((f) => ({ question: f.question.trim(), answer: f.answer.trim() }))
        .slice(0, 5)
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
    },
    store,
    store.settings.minQualityScore
  );

  const initialStatus: AutopilotArticleDraft['status'] =
    store.settings.mode === 'Manual' ? 'Draft' : 'Awaiting Approval';

  return {
    id: draftId,
    sourceType: 'ai',
    researchItemId: item.id,
    firestoreArticleId: null,
    slug: cleanSlug,
    title,
    seoTitle,
    seoDescription,
    keywords: Array.isArray(parsed.keywords)
      ? parsed.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 10)
      : [],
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
