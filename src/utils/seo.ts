import { getCategoryBySlug } from '../data/categories';
import { BlogArticle, PageSlug, ProductCategorySlug } from '../types';
import { isArticleFreshForPublicDisplay } from './articleFreshness';
import { getArticleSlugFromPage, getPathForPage, isAdminPage, PRODUCT_SLUGS } from './router';

interface SeoConfig {
  title: string;
  description: string;
  robots: string;
  canonicalUrl: string;
  ogType: 'website' | 'article';
  ogImage: string;
  jsonLd: Record<string, unknown>;
}

const SITE_NAME = 'FinovaX';
const DEFAULT_OG_IMAGE_PATH = '/assets/aistudio/eacc445c-c5be-4824-9327-266e1c875ba3_6e6f845d.png';

const STATIC_SEO: Record<string, { title: string; description: string }> = {
  home: {
    title: 'FinovaX — U.S. Financial Education & Product Comparisons',
    description:
      'Make smarter financial decisions with FinovaX. Explore U.S. credit cards, personal loans, business loans, mortgages, auto loans, insurance, credit building, and banking guides.',
  },
  blog: {
    title: 'Financial Education Blog & Consumer Guides | FinovaX',
    description:
      'Read plain-English U.S. personal finance articles, APR breakdowns, mortgage estimate guides, and answers to common consumer credit questions.',
  },
  about: {
    title: 'About FinovaX & Editorial Standards | FinovaX',
    description:
      'Learn how FinovaX, developed by Wajid Hussain, structures U.S. financial education and product comparisons with transparent disclosures.',
  },
  contact: {
    title: 'Contact FinovaX Editorial & Compliance Desk | FinovaX',
    description:
      'Submit editorial questions, content correction requests, or compliance inquiries directly to the FinovaX team.',
  },
  privacy: {
    title: 'Privacy Policy & Cookie Disclosures | FinovaX',
    description:
      'Read how FinovaX handles visitor privacy, inquiry data, cookies, third-party advertising disclosures, and U.S. consumer privacy rights.',
  },
  terms: {
    title: 'Terms and Conditions | FinovaX',
    description:
      'Review the educational terms of use and mandatory provider verification standards for FinovaX.',
  },
  disclaimer: {
    title: 'Financial Education Disclaimer | FinovaX',
    description:
      'Important U.S. financial disclaimer explaining that FinovaX provides educational content rather than financial, legal, or tax advice.',
  },
  'affiliate-disclosure': {
    title: 'Affiliate Disclosure | FinovaX',
    description:
      'Understand our FTC-aligned affiliate disclosure and commitment to transparent U.S. financial product comparisons.',
  },
  'editorial-policy': {
    title: 'Editorial Policy & Fact-Checking Standards | FinovaX',
    description:
      'Learn how FinovaX researches, reviews, and updates U.S. personal finance articles independently of commercial partner relationships.',
  },
  'financial-content-policy': {
    title: 'Financial Content Policy & Consumer Protection | FinovaX',
    description:
      'Review the strict accuracy, YMYL consumer protection, and advertising boundary rules governing financial content on FinovaX.',
  },
  admin: {
    title: 'Owner Dashboard | FinovaX',
    description: 'Private owner and admin dashboard for FinovaX.',
  },
  owner: {
    title: 'Owner Dashboard | FinovaX',
    description: 'Private owner and admin dashboard for FinovaX.',
  },
  'not-found': {
    title: 'Page Not Found (404) | FinovaX',
    description: 'The requested page could not be found on FinovaX.',
  },
};

function buildOrganizationSchema(origin: string) {
  return {
    '@type': 'Organization',
    '@id': `${origin}/#organization`,
    name: SITE_NAME,
    url: `${origin}/`,
    logo: `${origin}/assets/finovax-logo.png`,
    founder: {
      '@type': 'Person',
      name: 'Wajid Hussain',
    },
    areaServed: 'US',
  };
}

function buildWebSiteSchema(origin: string) {
  return {
    '@type': 'WebSite',
    '@id': `${origin}/#website`,
    name: SITE_NAME,
    url: `${origin}/`,
    publisher: { '@id': `${origin}/#organization` },
    inLanguage: 'en-US',
  };
}

function buildBreadcrumbSchema(items: { name: string; item: string }[]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((entry, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: entry.name,
      item: entry.item,
    })),
  };
}

export function getSeoForPage(
  page: PageSlug,
  extraArticles: BlogArticle[] = []
): SeoConfig {
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://finovax.example';

  const pathname =
    page === 'not-found' && typeof window !== 'undefined'
      ? window.location.pathname
      : getPathForPage(page);
  const canonicalUrl = `${origin}${pathname}`;

  const defaultOgImage = `${origin}${DEFAULT_OG_IMAGE_PATH}`;

  if (isAdminPage(page)) {
    const meta = STATIC_SEO.admin;
    return {
      title: meta.title,
      description: meta.description,
      robots: 'noindex, nofollow',
      canonicalUrl,
      ogType: 'website',
      ogImage: defaultOgImage,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [buildWebSiteSchema(origin)],
      },
    };
  }

  if (page === 'not-found') {
    const meta = STATIC_SEO['not-found'];
    return {
      title: meta.title,
      description: meta.description,
      robots: 'noindex, follow',
      canonicalUrl,
      ogType: 'website',
      ogImage: defaultOgImage,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [buildOrganizationSchema(origin), buildWebSiteSchema(origin)],
      },
    };
  }

  const articleSlug = getArticleSlugFromPage(page);
  if (articleSlug) {
    const article = extraArticles.find(
      (a) => a.slug === articleSlug && isArticleFreshForPublicDisplay(a.publishedAt)
    );
    if (!article) {
      const meta = STATIC_SEO['not-found'];
      return {
        title: meta.title,
        description: meta.description,
        robots: 'noindex, follow',
        canonicalUrl,
        ogType: 'website',
        ogImage: defaultOgImage,
        jsonLd: {
          '@context': 'https://schema.org',
          '@graph': [buildOrganizationSchema(origin), buildWebSiteSchema(origin)],
        },
      };
    }

    const articlePath = article.canonicalPath?.startsWith('/')
      ? article.canonicalPath
      : article.seoMetadata?.canonicalPath?.startsWith('/')
      ? article.seoMetadata.canonicalPath
      : pathname;
    const articleCanonicalUrl = `${origin}${articlePath}`;
    const articleOgImage = article.imagePath?.startsWith('/')
      ? `${origin}${article.imagePath}`
      : defaultOgImage;
    const faqEligible =
      article.seoMetadata?.faqSchemaEligible !== false && article.faqs.length > 0;
    const articleKeywords = [
      ...(article.tags || []),
      ...(article.keywords || []),
      ...(article.seoMetadata?.primaryKeyword ? [article.seoMetadata.primaryKeyword] : []),
      ...(article.seoMetadata?.secondaryKeywords || []),
    ].filter(Boolean);

    const graph: Record<string, unknown>[] = [
      buildOrganizationSchema(origin),
      buildWebSiteSchema(origin),
      {
        '@type': 'Article',
        headline: article.title,
        description: article.seoDescription,
        inLanguage: 'en-US',
        articleSection: article.categoryLabel,
        ...(articleKeywords.length > 0 ? { keywords: Array.from(new Set(articleKeywords)).slice(0, 10) } : {}),
        ...(article.publishedAt ? { datePublished: article.publishedAt } : {}),
        ...(article.lastReviewedAt || article.updatedAt || article.publishedAt
          ? { dateModified: article.lastReviewedAt || article.updatedAt || article.publishedAt }
          : {}),
        author: {
          '@type': 'Organization',
          name: article.authorName,
        },
        ...(article.reviewerName
          ? {
              reviewedBy: {
                '@type': 'Person',
                name: article.reviewerName,
              },
            }
          : {}),
        publisher: { '@id': `${origin}/#organization` },
        mainEntityOfPage: articleCanonicalUrl,
        image: articleOgImage,
      },
      buildBreadcrumbSchema([
        { name: 'Home', item: `${origin}/` },
        { name: 'Financial Guides', item: `${origin}/blog` },
        { name: article.title, item: articleCanonicalUrl },
      ]),
    ];

    if (faqEligible) {
      graph.push({
        '@type': 'FAQPage',
        mainEntity: article.faqs.map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: faq.answer,
          },
        })),
      });
    }

    return {
      title: article.seoTitle,
      description: article.seoDescription,
      robots: 'index, follow',
      canonicalUrl: articleCanonicalUrl,
      ogType: 'article',
      ogImage: articleOgImage,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': graph,
      },
    };
  }

  if (PRODUCT_SLUGS.includes(page as ProductCategorySlug)) {
    const category = getCategoryBySlug(page as ProductCategorySlug);
    if (category) {
      return {
        title: category.seoTitle,
        description: category.seoDescription,
        robots: 'index, follow',
        canonicalUrl,
        ogType: 'website',
        ogImage: defaultOgImage,
        jsonLd: {
          '@context': 'https://schema.org',
          '@graph': [
            buildOrganizationSchema(origin),
            buildWebSiteSchema(origin),
            {
              '@type': 'WebPage',
              name: category.title,
              description: category.seoDescription,
              url: canonicalUrl,
              isPartOf: { '@id': `${origin}/#website` },
            },
            buildBreadcrumbSchema([
              { name: 'Home', item: `${origin}/` },
              { name: category.title, item: canonicalUrl },
            ]),
            {
              '@type': 'FAQPage',
              name: `${category.title} FAQs`,
              mainEntity: category.faqs.map((faq) => ({
                '@type': 'Question',
                name: faq.question,
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: faq.answer,
                },
              })),
            },
          ],
        },
      };
    }
  }

  const meta = STATIC_SEO[page] ?? STATIC_SEO.home;
  const pageTitleShort = meta.title.split('|')[0]?.trim() || meta.title;
  const graph: Record<string, unknown>[] = [
    buildOrganizationSchema(origin),
    buildWebSiteSchema(origin),
    {
      '@type': 'WebPage',
      name: pageTitleShort,
      description: meta.description,
      url: canonicalUrl,
      isPartOf: { '@id': `${origin}/#website` },
    },
  ];

  if (page !== 'home') {
    graph.push(
      buildBreadcrumbSchema([
        { name: 'Home', item: `${origin}/` },
        { name: pageTitleShort, item: canonicalUrl },
      ])
    );
  }

  return {
    title: meta.title,
    description: meta.description,
    robots: 'index, follow',
    canonicalUrl,
    ogType: 'website',
    ogImage: defaultOgImage,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': graph,
    },
  };
}

export function applySeoTags(
  page: PageSlug,
  extraArticles: BlogArticle[] = []
): void {
  if (typeof document === 'undefined') return;
  const { title, description, robots, canonicalUrl, ogType, ogImage, jsonLd } = getSeoForPage(
    page,
    extraArticles
  );

  document.title = title;

  const upsertMeta = (attr: 'name' | 'property', key: string, content: string) => {
    let el = document.querySelector(`meta[${attr}="${key}"]`);
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content);
  };

  upsertMeta('name', 'description', description);
  upsertMeta('name', 'robots', robots);
  upsertMeta('property', 'og:site_name', SITE_NAME);
  upsertMeta('property', 'og:url', canonicalUrl);
  upsertMeta('property', 'og:type', ogType);
  upsertMeta('property', 'og:title', title);
  upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:image', ogImage);
  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', title);
  upsertMeta('name', 'twitter:description', description);
  upsertMeta('name', 'twitter:image', ogImage);

  let canonicalEl = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!canonicalEl) {
    canonicalEl = document.createElement('link');
    canonicalEl.rel = 'canonical';
    document.head.appendChild(canonicalEl);
  }
  canonicalEl.href = canonicalUrl;

  let scriptEl = document.getElementById('seo-jsonld') as HTMLScriptElement | null;
  if (!scriptEl) {
    scriptEl = document.createElement('script');
    scriptEl.id = 'seo-jsonld';
    scriptEl.type = 'application/ld+json';
    document.head.appendChild(scriptEl);
  }
  scriptEl.textContent = JSON.stringify(jsonLd);
}
