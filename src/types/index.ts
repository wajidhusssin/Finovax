export type ProductCategorySlug =
  | 'credit-cards'
  | 'personal-loans'
  | 'business-loans'
  | 'mortgages'
  | 'auto-loans'
  | 'insurance'
  | 'credit-building'
  | 'banking-savings';

export type PolicyPageSlug =
  | 'privacy'
  | 'terms'
  | 'disclaimer'
  | 'affiliate-disclosure'
  | 'editorial-policy'
  | 'financial-content-policy';

export type StaticPageSlug =
  | 'home'
  | ProductCategorySlug
  | 'blog'
  | 'about'
  | 'contact'
  | PolicyPageSlug
  | 'admin'
  | 'owner';

export type PageSlug = StaticPageSlug | `blog/${string}` | 'not-found';

export interface CategoryFaq {
  question: string;
  answer: string;
}

export interface ProductCategory {
  slug: ProductCategorySlug;
  title: string;
  shortTitle: string;
  tagline: string;
  description: string;
  heroSummary: string;
  educationalOverview?: string[];
  seoTitle: string;
  seoDescription: string;
  comparisonCriteria: string[];
  editorialChecklist: string[];
  comparisonDisclosureNote: string;
  faqs: CategoryFaq[];
}

export interface FinancialGuide {
  id: string;
  title: string;
  categorySlug: ProductCategorySlug;
  categoryLabel: string;
  readTime: string;
  updatedLabel: string;
  summary: string;
  imagePath: string;
  imageAlt: string;
  sections: {
    heading: string;
    body: string;
  }[];
  keyChecklist: string[];
}

export interface ArticleStructuredSection {
  heading: string;
  subheading?: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface ArticleOfferMeta {
  linkedOfferId?: string | null;
  providerName: string;
  productName: string;
  companyUrl: string;
  offerLandingUrl: string;
  affiliateTrackingUrl: string | null;
  offerExpiresAt?: string | null;
  ctaLabel: string;
  disclosureText: string;
  offerExpiredOrPaused?: boolean;
}

export interface BlogArticle {
  id: string;
  slug: string;
  sourceType?: 'ai' | 'manual';
  title: string;
  seoTitle: string;
  seoDescription: string;
  categorySlug: ProductCategorySlug | 'general';
  categoryLabel: string;
  readTime: string;
  authorName: string;
  authorRole: string;
  reviewerName?: string;
  reviewerRole?: string;
  lastReviewedAt?: string;
  excerpt: string;
  imagePath?: string;
  imageAlt?: string;
  contentParagraphs: string[];
  structuredSections?: ArticleStructuredSection[];
  relatedCategorySlugs?: ProductCategorySlug[];
  keyTakeaways: string[];
  faqs: CategoryFaq[];
  bodyMarkdown?: string;
  internalLinks?: {
    label: string;
    targetPath: string;
    reason: string;
  }[];
  sourceReferences?: {
    title: string;
    publisher: string;
    url: string;
    publishedAt: string;
  }[];
  offerMeta?: ArticleOfferMeta | null;
  canonicalPath?: string;
  tags?: string[];
  keywords?: string[];
  seoMetadata?: {
    searchIntent?: string;
    primaryKeyword?: string;
    secondaryKeywords?: string[];
    semanticTerms?: string[];
    canonicalPath?: string;
    faqSchemaEligible?: boolean;
    articleSchemaEligible?: boolean;
    imageRecommendation?: string | null;
  };
  publishedAt?: string | null;
  updatedAt?: string;
}
