import {
  CATEGORY_LABEL_TO_SLUG,
  type AutopilotArticleDraft,
  type CategoryCoverageMetric,
  type FinancialCategoryLabel,
  VALID_FINANCIAL_CATEGORIES,
} from './types.ts';

export const MAX_PUBLIC_ARTICLE_AGE_DAYS = 10;
export const TEN_DAYS_MS = MAX_PUBLIC_ARTICLE_AGE_DAYS * 24 * 60 * 60 * 1000;
export const DEFAULT_PUBLISH_HOUR_ET = 9;
export const DEFAULT_CATCH_UP_HOURS = 6;
export const SCHEDULED_WEEKDAYS_ET = new Set(['Monday', 'Wednesday', 'Friday']);

export interface NewYorkDateParts {
  year: number;
  month: number;
  day: number;
  weekday: string;
  hour: number;
  minute: number;
  second: number;
  isoDate: string;
}

/**
 * Computes deterministic wall-clock calendar fields in America/New_York (handles EST/EDT DST).
 */
export function getNewYorkParts(date: Date = new Date()): NewYorkDateParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const lookup: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      lookup[part.type] = part.value;
    }
  }

  const year = Number(lookup.year || 1970);
  const month = Number(lookup.month || 1);
  const day = Number(lookup.day || 1);
  const hour = Number(lookup.hour || 0) % 24;
  const minute = Number(lookup.minute || 0);
  const second = Number(lookup.second || 0);
  const weekday = lookup.weekday || 'Monday';
  const isoDate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  return { year, month, day, weekday, hour, minute, second, isoDate };
}

/**
 * Returns ISO-8601 week key in America/New_York calendar context (e.g. "2026-W51").
 */
export function getIsoWeekKeyEt(date: Date = new Date()): string {
  const ny = getNewYorkParts(date);
  const utcDate = new Date(Date.UTC(ny.year, ny.month - 1, ny.day));
  const dayNum = utcDate.getUTCDay() || 7;
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utcDate.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utcDate.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function isScheduledWeekdayEt(weekday: string): boolean {
  return SCHEDULED_WEEKDAYS_ET.has(weekday);
}

/**
 * Builds deterministic Firestore lock/slot identifier for Mon/Wed/Fri 9:00 AM America/New_York.
 */
export function getScheduledSlotKeyEt(
  date: Date = new Date(),
  publishHourEt: number = DEFAULT_PUBLISH_HOUR_ET
): string {
  const ny = getNewYorkParts(date);
  const paddedHour = String(Math.max(0, Math.min(23, publishHourEt))).padStart(2, '0');
  return `slot-${ny.isoDate}-${paddedHour}ET`;
}

/**
 * Checks whether the current New York wall-clock time falls on Monday, Wednesday, or Friday
 * inside [publishHourEt, publishHourEt + catchUpHours) so delayed crons or Render wake-ups catch up safely.
 */
export function isWithinScheduledCatchUpWindowEt(
  date: Date = new Date(),
  publishHourEt: number = DEFAULT_PUBLISH_HOUR_ET,
  catchUpHours: number = DEFAULT_CATCH_UP_HOURS
): boolean {
  const ny = getNewYorkParts(date);
  if (!isScheduledWeekdayEt(ny.weekday)) {
    return false;
  }
  const minutesSinceMidnight = ny.hour * 60 + ny.minute;
  const windowStart = publishHourEt * 60;
  const windowEnd = (publishHourEt + Math.max(1, catchUpHours)) * 60;
  return minutesSinceMidnight >= windowStart && minutesSinceMidnight < windowEnd;
}

/**
 * Finds the next upcoming Monday, Wednesday, or Friday 9:00 AM America/New_York timestamp.
 */
export function getNextScheduledSlotEt(
  fromDate: Date = new Date(),
  publishHourEt: number = DEFAULT_PUBLISH_HOUR_ET
): { slotKey: string; scheduledAtIso: string } {
  const startMs = fromDate.getTime();
  // Step hour-by-hour up to 8 days (192 hours) using NY wall-clock inspection for exact DST safety
  for (let offsetHours = 0; offsetHours <= 192; offsetHours += 1) {
    const candidate = new Date(startMs + offsetHours * 60 * 60 * 1000);
    const aligned = new Date(candidate);
    aligned.setUTCMinutes(0, 0, 0);
    if (aligned.getTime() <= startMs) continue;

    const ny = getNewYorkParts(aligned);
    if (isScheduledWeekdayEt(ny.weekday) && ny.hour === publishHourEt) {
      return {
        slotKey: getScheduledSlotKeyEt(aligned, publishHourEt),
        scheduledAtIso: aligned.toISOString(),
      };
    }
  }

  const fallback = new Date(startMs + 48 * 60 * 60 * 1000);
  return {
    slotKey: getScheduledSlotKeyEt(fallback, publishHourEt),
    scheduledAtIso: fallback.toISOString(),
  };
}

/**
 * Strict 10-day freshness window check:
 * Valid only if publishedAt <= nowMs AND (nowMs - publishedAt) <= 10 days.
 */
export function isArticleWithinDisplayWindow(
  publishedAt: string | null | undefined,
  nowMs: number = Date.now(),
  days: number = MAX_PUBLIC_ARTICLE_AGE_DAYS
): boolean {
  if (!publishedAt) return false;
  const pubMs = Date.parse(publishedAt);
  if (!Number.isFinite(pubMs)) return false;
  const maxAgeMs = Math.max(1, days) * 24 * 60 * 60 * 1000;
  const ageMs = nowMs - pubMs;
  return ageMs >= 0 && ageMs <= maxAgeMs;
}

export function computeExpiresAtIso(
  publishedAtIso: string,
  days: number = MAX_PUBLIC_ARTICLE_AGE_DAYS
): string {
  const pubMs = Date.parse(publishedAtIso);
  if (!Number.isFinite(pubMs)) {
    throw new Error('Cannot compute expiresAt from invalid publishedAt timestamp.');
  }
  const maxAgeMs = Math.max(1, days) * 24 * 60 * 60 * 1000;
  return new Date(pubMs + maxAgeMs).toISOString();
}

export function getRemainingDisplayDays(
  publishedAt: string | null | undefined,
  nowMs: number = Date.now(),
  days: number = MAX_PUBLIC_ARTICLE_AGE_DAYS
): number {
  if (!publishedAt) return 0;
  const pubMs = Date.parse(publishedAt);
  if (!Number.isFinite(pubMs)) return 0;
  const expiresMs = pubMs + Math.max(1, days) * 24 * 60 * 60 * 1000;
  const remainingMs = expiresMs - nowMs;
  if (remainingMs <= 0) return 0;
  return Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
}

export function computeCategoryCoverageStats(
  drafts: AutopilotArticleDraft[],
  nowMs: number = Date.now()
): CategoryCoverageMetric[] {
  return VALID_FINANCIAL_CATEGORIES.map((categoryLabel) => {
    const categoryDrafts = drafts.filter((d) => d.categoryLabel === categoryLabel);
    const published = categoryDrafts
      .filter((d) => d.status === 'Published' && d.publishedAt)
      .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));

    const freshCount = published.filter((d) =>
      isArticleWithinDisplayWindow(d.publishedAt, nowMs)
    ).length;

    return {
      categoryLabel,
      categorySlug: CATEGORY_LABEL_TO_SLUG[categoryLabel],
      totalArticles: categoryDrafts.filter((d) => d.status !== 'Rejected').length,
      freshPublicCount: freshCount,
      lastPublishedAt: published[0]?.publishedAt ?? null,
    };
  });
}

/**
 * Intelligent 8-category rotator:
 * Prioritizes categories with 0 fresh articles first, then fewest total articles,
 * then oldest lastPublishedAt, using rotationCursor only as deterministic tie-breaker.
 */
export function selectNextTargetCategory(
  drafts: AutopilotArticleDraft[],
  rotationCursor = 0,
  nowMs: number = Date.now()
): FinancialCategoryLabel {
  const stats = computeCategoryCoverageStats(drafts, nowMs);
  const rotated = stats.map((item, idx) => ({
    item,
    tieRank: (idx - (rotationCursor % stats.length) + stats.length) % stats.length,
  }));

  rotated.sort((a, b) => {
    if (a.item.freshPublicCount !== b.item.freshPublicCount) {
      return a.item.freshPublicCount - b.item.freshPublicCount;
    }
    if (a.item.totalArticles !== b.item.totalArticles) {
      return a.item.totalArticles - b.item.totalArticles;
    }
    const aLast = a.item.lastPublishedAt || '';
    const bLast = b.item.lastPublishedAt || '';
    if (aLast !== bLast) {
      return aLast.localeCompare(bLast);
    }
    return a.tieRank - b.tieRank;
  });

  return rotated[0]?.item.categoryLabel ?? VALID_FINANCIAL_CATEGORIES[0];
}
