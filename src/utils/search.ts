import { PRODUCT_CATEGORIES } from '../data/categories';
import { FEATURED_GUIDES } from '../data/guides';
import { BlogArticle, FinancialGuide, PageSlug } from '../types';
import { isArticleFreshForPublicDisplay } from './articleFreshness';

export type SearchContentType = 'Article' | 'Category' | 'Financial Guide' | 'FAQ';

export interface SearchResultItem {
  id: string;
  title: string;
  description: string;
  categoryLabel: string;
  contentType: SearchContentType;
  page?: PageSlug;
  guide?: FinancialGuide;
  score: number;
}

const PUBLIC_BLOG_FAQS = [
  {
    question: 'Are the rates or examples discussed in blog articles personalized quotes?',
    answer:
      'No. All articles provide general U.S. financial education using illustrative scenarios. Always confirm current APRs, fees, and eligibility directly with licensed financial institutions.',
    categoryLabel: 'Financial Guides',
    page: 'blog' as PageSlug,
  },
  {
    question: 'How often should U.S. consumers compare credit, loan, and deposit terms?',
    answer:
      'Many households review insurance, high-yield savings, and credit card structures annually, and compare at least 3 lender disclosures before signing any personal, auto, or mortgage loan.',
    categoryLabel: 'Financial Guides',
    page: 'blog' as PageSlug,
  },
  {
    question: 'Does FinovaX provide personalized financial advice?',
    answer:
      'No. Our guides and articles are strictly educational resources designed to explain common terms, disclosures, and comparison steps.',
    categoryLabel: 'Financial Guides',
    page: 'blog' as PageSlug,
  },
];

export function tokenizeQuery(query: string): string[] {
  return Array.from(
    new Set(
      query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
    )
  );
}

function matchesAllTerms(text: string, terms: string[]): boolean {
  if (terms.length === 0) return false;
  const lower = text.toLowerCase();
  return terms.every((term) => lower.includes(term));
}

function buildSnippet(
  preferredSummary: string,
  fallbackText: string,
  terms: string[],
  maxLen = 175
): string {
  const cleanSummary = preferredSummary.replace(/\s+/g, ' ').trim();
  if (cleanSummary && terms.some((t) => cleanSummary.toLowerCase().includes(t))) {
    return cleanSummary.length > maxLen ? `${cleanSummary.slice(0, maxLen - 1).trimEnd()}…` : cleanSummary;
  }

  const cleanFallback = fallbackText.replace(/\s+/g, ' ').trim();
  if (!cleanFallback) {
    return cleanSummary.length > maxLen ? `${cleanSummary.slice(0, maxLen - 1).trimEnd()}…` : cleanSummary;
  }

  const lower = cleanFallback.toLowerCase();
  let matchIndex = -1;
  for (const term of terms) {
    const idx = lower.indexOf(term);
    if (idx !== -1 && (matchIndex === -1 || idx < matchIndex)) {
      matchIndex = idx;
    }
  }

  if (matchIndex === -1) {
    return cleanSummary || (cleanFallback.length > maxLen ? `${cleanFallback.slice(0, maxLen - 1).trimEnd()}…` : cleanFallback);
  }

  const start = Math.max(0, matchIndex - 55);
  const slice = cleanFallback.slice(start, start + maxLen).trim();
  const prefix = start > 0 ? '…' : '';
  const suffix = start + maxLen < cleanFallback.length ? '…' : '';
  return `${prefix}${slice}${suffix}`;
}

function scoreFieldMatches(
  terms: string[],
  phrase: string,
  title: string,
  category: string,
  summary: string
): number {
  const lowerTitle = title.toLowerCase();
  const lowerCat = category.toLowerCase();
  const lowerSummary = summary.toLowerCase();

  let score = 10;
  if (lowerTitle === phrase) score += 120;
  else if (lowerTitle.includes(phrase)) score += 70;

  if (lowerCat.includes(phrase)) score += 45;
  if (lowerSummary.includes(phrase)) score += 25;

  for (const term of terms) {
    if (lowerTitle.includes(term)) score += 30;
    if (lowerCat.includes(term)) score += 16;
    if (lowerSummary.includes(term)) score += 10;
  }

  return score;
}

export function buildPublicSearchResults(
  query: string,
  extraArticles: BlogArticle[] = []
): SearchResultItem[] {
  const phrase = query.trim().toLowerCase();
  const terms = tokenizeQuery(query);
  if (terms.length === 0) return [];

  const results: SearchResultItem[] = [];

  // 1. Financial Categories
  for (const cat of PRODUCT_CATEGORIES) {
    const bodyText = [
      ...(cat.educationalOverview || []),
      cat.heroSummary,
      ...cat.comparisonCriteria,
      ...cat.editorialChecklist,
      ...cat.faqs.map((f) => `${f.question} ${f.answer}`),
    ].join(' ');
    const fullText = `${cat.title} ${cat.shortTitle} ${cat.tagline} ${cat.description} ${bodyText}`;

    if (matchesAllTerms(fullText, terms)) {
      results.push({
        id: `cat-${cat.slug}`,
        title: cat.title,
        description: buildSnippet(cat.description, bodyText, terms),
        categoryLabel: cat.shortTitle,
        contentType: 'Category',
        page: cat.slug,
        score: scoreFieldMatches(terms, phrase, cat.title, cat.shortTitle, cat.description) + 34,
      });
    }

    // Category FAQs
    cat.faqs.forEach((faq, idx) => {
      const faqText = `${faq.question} ${faq.answer} ${cat.title}`;
      if (matchesAllTerms(`${faq.question} ${faq.answer}`, terms)) {
        results.push({
          id: `faq-cat-${cat.slug}-${idx}`,
          title: faq.question,
          description: buildSnippet(faq.answer, faq.answer, terms),
          categoryLabel: cat.shortTitle,
          contentType: 'FAQ',
          page: cat.slug,
          score: scoreFieldMatches(terms, phrase, faq.question, cat.shortTitle, faq.answer) - 22,
        });
      } else if (terms.length > 1 && matchesAllTerms(faqText, terms)) {
        results.push({
          id: `faq-cat-${cat.slug}-${idx}`,
          title: faq.question,
          description: buildSnippet(faq.answer, faq.answer, terms),
          categoryLabel: cat.shortTitle,
          contentType: 'FAQ',
          page: cat.slug,
          score: scoreFieldMatches(terms, phrase, faq.question, cat.shortTitle, faq.answer) - 28,
        });
      }
    });
  }

  // 2. Published Blog Articles (live published fresh articles strictly within 10 days, deduplicated)
  const seenSlugs = new Set<string>();
  const allPublishedArticles: BlogArticle[] = [];
  const nowMs = Date.now();
  for (const article of extraArticles) {
    if (!isArticleFreshForPublicDisplay(article.publishedAt, nowMs)) {
      continue;
    }
    if (!seenSlugs.has(article.slug)) {
      seenSlugs.add(article.slug);
      allPublishedArticles.push(article);
    }
  }

  for (const article of allPublishedArticles) {
    const structuredText = (article.structuredSections || [])
      .map((sec) =>
        [sec.heading, sec.subheading || '', ...sec.paragraphs, ...(sec.bullets || [])].join(' ')
      )
      .join(' ');
    const markdownText = article.bodyMarkdown
      ? article.bodyMarkdown.replace(/[#*_`>\-]+/g, ' ')
      : '';
    const faqText = (article.faqs || []).map((f) => `${f.question} ${f.answer}`).join(' ');
    const bodyText = [
      ...article.contentParagraphs,
      structuredText,
      markdownText,
      ...(article.keyTakeaways || []),
      faqText,
    ]
      .filter(Boolean)
      .join(' ');

    const fullText = `${article.title} ${article.seoTitle} ${article.categoryLabel} ${article.excerpt} ${bodyText}`;

    if (matchesAllTerms(fullText, terms)) {
      results.push({
        id: `article-${article.slug}`,
        title: article.title,
        description: buildSnippet(article.excerpt, bodyText, terms),
        categoryLabel: article.categoryLabel,
        contentType: 'Article',
        page: `blog/${article.slug}`,
        score:
          scoreFieldMatches(
            terms,
            phrase,
            article.title,
            article.categoryLabel,
            article.excerpt
          ) + 28,
      });
    }

    (article.faqs || []).forEach((faq, idx) => {
      if (matchesAllTerms(`${faq.question} ${faq.answer}`, terms)) {
        results.push({
          id: `faq-art-${article.slug}-${idx}`,
          title: faq.question,
          description: buildSnippet(faq.answer, faq.answer, terms),
          categoryLabel: article.categoryLabel,
          contentType: 'FAQ',
          page: `blog/${article.slug}`,
          score: scoreFieldMatches(terms, phrase, faq.question, article.categoryLabel, faq.answer) - 24,
        });
      }
    });
  }

  // 3. Featured Financial Guides
  for (const guide of FEATURED_GUIDES) {
    const bodyText = [
      ...guide.sections.map((s) => `${s.heading} ${s.body}`),
      ...guide.keyChecklist,
    ].join(' ');
    const fullText = `${guide.title} ${guide.categoryLabel} ${guide.summary} ${bodyText}`;

    if (matchesAllTerms(fullText, terms)) {
      results.push({
        id: `guide-${guide.id}`,
        title: guide.title,
        description: buildSnippet(guide.summary, bodyText, terms),
        categoryLabel: guide.categoryLabel,
        contentType: 'Financial Guide',
        guide,
        score: scoreFieldMatches(terms, phrase, guide.title, guide.categoryLabel, guide.summary) + 22,
      });
    }
  }

  // 4. General Blog FAQs
  PUBLIC_BLOG_FAQS.forEach((faq, idx) => {
    if (matchesAllTerms(`${faq.question} ${faq.answer}`, terms)) {
      results.push({
        id: `faq-blog-${idx}`,
        title: faq.question,
        description: buildSnippet(faq.answer, faq.answer, terms),
        categoryLabel: faq.categoryLabel,
        contentType: 'FAQ',
        page: faq.page,
        score: scoreFieldMatches(terms, phrase, faq.question, faq.categoryLabel, faq.answer) - 24,
      });
    }
  });

  const typeOrder: Record<SearchContentType, number> = {
    Category: 0,
    Article: 1,
    'Financial Guide': 2,
    FAQ: 3,
  };

  return results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return typeOrder[a.contentType] - typeOrder[b.contentType];
  });
}

export interface HighlightSegment {
  text: string;
  highlight: boolean;
}

export function splitHighlightSegments(text: string, query: string): HighlightSegment[] {
  const terms = tokenizeQuery(query).sort((a, b) => b.length - a.length);
  if (terms.length === 0 || !text) {
    return [{ text, highlight: false }];
  }

  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);

  return parts
    .filter((part) => part.length > 0)
    .map((part) => {
      const lowerPart = part.toLowerCase();
      return {
        text: part,
        highlight: terms.some((t) => t === lowerPart),
      };
    });
}
