import { BLOG_ARTICLES } from '../data/blog';
import { PageSlug, PolicyPageSlug, ProductCategorySlug, StaticPageSlug } from '../types';

export const PRODUCT_SLUGS: ProductCategorySlug[] = [
  'credit-cards',
  'personal-loans',
  'business-loans',
  'mortgages',
  'auto-loans',
  'insurance',
  'credit-building',
  'banking-savings',
];

export const POLICY_SLUGS: PolicyPageSlug[] = [
  'privacy',
  'terms',
  'disclaimer',
  'affiliate-disclosure',
  'editorial-policy',
  'financial-content-policy',
];

export const PUBLIC_STATIC_SLUGS: StaticPageSlug[] = [
  'home',
  ...PRODUCT_SLUGS,
  'blog',
  'about',
  'contact',
  ...POLICY_SLUGS,
];

export const STATIC_PAGE_SLUGS: StaticPageSlug[] = [
  ...PUBLIC_STATIC_SLUGS,
  'admin',
  'owner',
];

function parseSegmentToPage(rawSegment: string): PageSlug {
  const cleaned = rawSegment.replace(/^\/+|\/+$/g, '').trim().toLowerCase();
  if (!cleaned) return 'home';

  if (cleaned === 'owner' || cleaned === 'admin') {
    return 'admin';
  }

  if (PUBLIC_STATIC_SLUGS.includes(cleaned as StaticPageSlug)) {
    return cleaned as StaticPageSlug;
  }

  if (cleaned.startsWith('blog/')) {
    const articleSlug = cleaned.slice(5);
    if (articleSlug && /^[a-z0-9-]+$/.test(articleSlug)) {
      return `blog/${articleSlug}`;
    }
    return 'not-found';
  }

  return 'not-found';
}

export function parseLocationToPage(pathname: string, hash: string): PageSlug {
  const cleanPath = pathname.replace(/\/+$/, '').toLowerCase();

  if (cleanPath && cleanPath !== '/') {
    return parseSegmentToPage(cleanPath);
  }

  // Backward compatibility for legacy hash URLs (#/personal-loans, #/blog/...)
  if (hash && hash.startsWith('#/')) {
    const hashTarget = hash.slice(2);
    return parseSegmentToPage(hashTarget);
  }

  return 'home';
}

export function parseHashToPage(hash: string): PageSlug {
  return parseLocationToPage(
    typeof window !== 'undefined' ? window.location.pathname : '/',
    hash
  );
}

export function getPathForPage(page: PageSlug): string {
  if (page === 'home') return '/';
  if (page === 'admin' || page === 'owner') return '/admin';
  if (page === 'not-found') return '/404';
  return `/${page}`;
}

export function getHashForPage(page: PageSlug): string {
  return getPathForPage(page);
}

export function getArticleSlugFromPage(page: PageSlug): string | null {
  if (page.startsWith('blog/')) {
    return page.slice(5);
  }
  return null;
}

export function isAdminPage(page: PageSlug): boolean {
  return page === 'admin' || page === 'owner';
}
