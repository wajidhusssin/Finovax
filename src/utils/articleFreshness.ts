export const MAX_PUBLIC_ARTICLE_AGE_DAYS = 10;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Returns true if and only if an article has a valid publishedAt timestamp
 * within the latest `maxAgeDays` (default 10 days) and not in the future.
 */
export function isArticleFreshForPublicDisplay(
  publishedAt?: string | null,
  nowMs: number = Date.now(),
  maxAgeDays: number = MAX_PUBLIC_ARTICLE_AGE_DAYS
): boolean {
  if (!publishedAt || typeof publishedAt !== 'string') {
    return false;
  }
  const pubMs = Date.parse(publishedAt);
  if (!Number.isFinite(pubMs)) {
    return false;
  }
  if (pubMs > nowMs) {
    return false;
  }
  return nowMs - pubMs <= maxAgeDays * MS_PER_DAY;
}

export function getRemainingPublicDays(
  publishedAt?: string | null,
  nowMs: number = Date.now(),
  maxAgeDays: number = MAX_PUBLIC_ARTICLE_AGE_DAYS
): number {
  if (!publishedAt) return 0;
  const pubMs = Date.parse(publishedAt);
  if (!Number.isFinite(pubMs)) return 0;
  const expiresMs = pubMs + Math.max(1, maxAgeDays) * MS_PER_DAY;
  const remainingMs = expiresMs - nowMs;
  if (remainingMs <= 0) return 0;
  return Math.ceil(remainingMs / MS_PER_DAY);
}
