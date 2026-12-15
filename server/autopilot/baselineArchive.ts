import { BLOG_ARTICLES } from '../../src/data/blog.ts';
import type { BlogArticle } from '../../src/types/index.ts';

/**
 * Server-only private accessor for the 6 preserved baseline articles in src/data/blog.ts.
 * Never imported by Vite frontend code, keeping full article bodies completely out of public JS bundles.
 */
export function getArchivedBaselineArticles(): BlogArticle[] {
  return BLOG_ARTICLES.map((article) => ({ ...article }));
}

export function getArchivedBaselineSeeds(): { title: string; slug: string; category: string }[] {
  return BLOG_ARTICLES.map((article) => ({
    title: article.title,
    slug: article.slug,
    category: article.categoryLabel,
  }));
}

export function getArchivedBaselineSlugSet(): Set<string> {
  return new Set(BLOG_ARTICLES.map((article) => article.slug.toLowerCase()));
}
