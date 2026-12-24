import dns from 'dns/promises';
import net from 'net';
import {
  type AutopilotSource,
  CATEGORY_LABEL_TO_SLUG,
  type FinancialCategoryLabel,
  VALID_FINANCIAL_CATEGORIES,
} from './types.ts';
import {
  classifyFinancialCategory,
  evaluateTopicRelevance,
  type TopicRelevanceEvaluation,
} from './topicRelevance.ts';

export { classifyFinancialCategory, evaluateTopicRelevance };

export interface DiscoveredFeedItem {
  headline: string;
  sourceUrl: string;
  publishedAt: string;
  summarySnippet: string;
  suggestedCategory: FinancialCategoryLabel;
  relevanceScore?: number;
  isRelevant?: boolean;
  rejectionReason?: string | null;
  sourceReliabilityTier?: 'official-gov' | 'reputable-us-media';
  freshnessStatus?: 'fresh' | 'aging' | 'stale' | 'unknown';
  freshnessDays?: number | null;
  researchNotes?: string | null;
}

const USER_AGENT = 'FinovaX-Editorial-Bot/1.0 (+https://finovax.example/editorial-policy)';
const robotsCache = new Map<string, { fetchedAt: number; disallowedPrefixes: string[] }>();

function isPrivateOrLoopbackIp(ip: string): boolean {
  const cleaned = ip.replace(/^::ffff:/i, '');
  if (net.isIPv4(cleaned)) {
    const parts = cleaned.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(cleaned)) {
    const lower = cleaned.toLowerCase();
    if (lower === '::1' || lower === '::' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
      return true;
    }
  }
  return false;
}

export async function validateSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid source URL format.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS source URLs are permitted for security.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Private or localhost source hosts are not allowed.');
  }

  if (net.isIP(host) && isPrivateOrLoopbackIp(host)) {
    throw new Error('Direct private IP addresses are not allowed.');
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) {
      throw new Error(`DNS lookup failed for ${host}.`);
    }
    for (const rec of records) {
      if (isPrivateOrLoopbackIp(rec.address)) {
        throw new Error(`Blocked non-public IP resolution for ${host}.`);
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Blocked')) throw err;
    throw new Error(`Unable to resolve source host ${host}: ${err instanceof Error ? err.message : String(err)}`);
  }

  return parsed;
}

async function safeFetchHttpsWithRedirects(
  initialUrl: string,
  init: RequestInit,
  maxRedirects = 5
): Promise<{ response: Response; finalUrl: URL }> {
  let currentUrl = await validateSafeExternalUrl(initialUrl);

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const response = await fetch(currentUrl.toString(), {
      ...init,
      redirect: 'manual',
    });

    if (
      response.status === 301 ||
      response.status === 302 ||
      response.status === 303 ||
      response.status === 307 ||
      response.status === 308
    ) {
      const location = response.headers.get('location');
      if (!location) {
        throw new Error(`Redirect response (${response.status}) missing Location header.`);
      }
      if (hop === maxRedirects) {
        throw new Error(`Too many redirects while fetching ${currentUrl.hostname}.`);
      }
      const nextRaw = new URL(location, currentUrl).toString();
      currentUrl = await validateSafeExternalUrl(nextRaw);
      continue;
    }

    return { response, finalUrl: currentUrl };
  }

  throw new Error('Redirect limit exceeded.');
}

async function checkRobotsTxtAllowed(targetUrl: URL): Promise<{ allowed: boolean; reason?: string }> {
  const origin = targetUrl.origin;
  const cached = robotsCache.get(origin);
  let disallowedPrefixes: string[] = [];

  if (cached && Date.now() - cached.fetchedAt < 60 * 60 * 1000) {
    disallowedPrefixes = cached.disallowedPrefixes;
  } else {
    try {
      const { response: robotsResp } = await safeFetchHttpsWithRedirects(`${origin}/robots.txt`, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(5000),
      });
      if (robotsResp.ok) {
        const text = await robotsResp.text();
        let activeBlock = false;
        for (const rawLine of text.split(/\r?\n/)) {
          const line = rawLine.split('#')[0].trim();
          if (!line) continue;
          const [rawKey, ...rest] = line.split(':');
          if (!rawKey || rest.length === 0) continue;
          const key = rawKey.trim().toLowerCase();
          const val = rest.join(':').trim();
          if (key === 'user-agent') {
            const ua = val.toLowerCase();
            activeBlock = ua === '*' || ua.includes('finovax');
          } else if (activeBlock && key === 'disallow' && val) {
            disallowedPrefixes.push(val);
          }
        }
      }
    } catch {
      // If robots.txt cannot be reached transiently, fail open for official RSS/API endpoints
      disallowedPrefixes = [];
    }
    robotsCache.set(origin, { fetchedAt: Date.now(), disallowedPrefixes });
  }

  const reqPath = `${targetUrl.pathname}${targetUrl.search}`;
  for (const prefix of disallowedPrefixes) {
    if (prefix === '/') {
      return { allowed: false, reason: `robots.txt on ${targetUrl.hostname} disallows automated crawling (Disallow: /).` };
    }
    if (prefix.length > 1 && reqPath.startsWith(prefix)) {
      return { allowed: false, reason: `robots.txt disallows path "${prefix}" on ${targetUrl.hostname}.` };
    }
  }

  return { allowed: true };
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = regex.exec(block);
  return match ? decodeXmlEntities(match[1]) : '';
}

function extractAtomLink(block: string): string {
  const altMatch = /<link[^>]+rel=["']alternate["'][^>]+href=["']([^"']+)["'][^>]*\/?>/i.exec(block);
  if (altMatch?.[1]) return altMatch[1].trim();
  const hrefMatch = /<link[^>]+href=["']([^"']+)["'][^>]*\/?>/i.exec(block);
  if (hrefMatch?.[1]) return hrefMatch[1].trim();
  return extractTag(block, 'link') || extractTag(block, 'id');
}

export function normalizeDateIso(raw: string): string {
  if (!raw || !String(raw).trim()) return '';
  const ms = Date.parse(String(raw).trim());
  return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
}

function parseRssOrAtom(
  xml: string,
  fallbackCategory: FinancialCategoryLabel,
  sourceOrg = '',
  trustTier?: 'official-gov' | 'reputable-us-media',
  maxItems = 15
): DiscoveredFeedItem[] {
  const results: DiscoveredFeedItem[] = [];

  const rssItems = [...xml.matchAll(/<item(?:\s+[^>]*)?>([\s\S]*?)<\/item>/gi)];
  if (rssItems.length > 0) {
    for (const match of rssItems.slice(0, maxItems)) {
      const block = match[1];
      const headline = extractTag(block, 'title');
      const link = extractTag(block, 'link') || extractTag(block, 'guid');
      const pubRaw =
        extractTag(block, 'pubDate') ||
        extractTag(block, 'dc:date') ||
        extractTag(block, 'published') ||
        extractTag(block, 'updated');
      const rawDesc =
        extractTag(block, 'description') ||
        extractTag(block, 'summary') ||
        extractTag(block, 'content:encoded');

      if (!headline || !link || !/^https:\/\//i.test(link)) continue;

      const publishedAtIso = normalizeDateIso(pubRaw);
      const summarySnippet = rawDesc.slice(0, 650) || headline;
      const relevance = evaluateTopicRelevance(
        headline,
        summarySnippet,
        sourceOrg,
        link,
        trustTier,
        publishedAtIso
      );

      results.push({
        headline: headline.slice(0, 220),
        sourceUrl: link,
        publishedAt: publishedAtIso,
        summarySnippet,
        suggestedCategory: relevance.matchedCategory || classifyFinancialCategory(headline, summarySnippet, fallbackCategory),
        relevanceScore: relevance.relevanceScore,
        isRelevant: relevance.isRelevant,
        rejectionReason: relevance.rejectionReason,
        sourceReliabilityTier: relevance.sourceReliabilityTier,
        freshnessStatus: relevance.freshnessStatus,
        freshnessDays: relevance.freshnessDays,
        researchNotes: relevance.researchNotes,
      });
    }
    return results;
  }

  const atomEntries = [...xml.matchAll(/<entry(?:\s+[^>]*)?>([\s\S]*?)<\/entry>/gi)];
  for (const match of atomEntries.slice(0, maxItems)) {
    const block = match[1];
    const headline = extractTag(block, 'title');
    const link = extractAtomLink(block);
    const pubRaw = extractTag(block, 'published') || extractTag(block, 'updated');
    const rawDesc = extractTag(block, 'summary') || extractTag(block, 'content');

    if (!headline || !link || !/^https:\/\//i.test(link)) continue;

    const publishedAtIso = normalizeDateIso(pubRaw);
    const summarySnippet = rawDesc.slice(0, 650) || headline;
    const relevance = evaluateTopicRelevance(
      headline,
      summarySnippet,
      sourceOrg,
      link,
      trustTier,
      publishedAtIso
    );

    results.push({
      headline: headline.slice(0, 220),
      sourceUrl: link,
      publishedAt: publishedAtIso,
      summarySnippet,
      suggestedCategory: relevance.matchedCategory || classifyFinancialCategory(headline, summarySnippet, fallbackCategory),
      relevanceScore: relevance.relevanceScore,
      isRelevant: relevance.isRelevant,
      rejectionReason: relevance.rejectionReason,
      sourceReliabilityTier: relevance.sourceReliabilityTier,
      freshnessStatus: relevance.freshnessStatus,
      freshnessDays: relevance.freshnessDays,
      researchNotes: relevance.researchNotes,
    });
  }

  return results;
}

function parseFederalRegisterJson(
  jsonText: string,
  fallbackCategory: FinancialCategoryLabel,
  sourceOrg = 'Federal Register',
  trustTier?: 'official-gov' | 'reputable-us-media'
): DiscoveredFeedItem[] {
  const parsed = JSON.parse(jsonText) as {
    results?: {
      title?: string;
      abstract?: string;
      html_url?: string;
      publication_date?: string;
      type?: string;
      document_number?: string;
    }[];
  };

  if (!Array.isArray(parsed.results)) {
    throw new Error('Unexpected Federal Register API JSON format.');
  }

  const items: DiscoveredFeedItem[] = [];
  for (const doc of parsed.results.slice(0, 15)) {
    const headline = String(doc.title || '').trim();
    const link = String(doc.html_url || '').trim();
    if (!headline || !/^https:\/\//i.test(link)) continue;
    const snippet =
      String(doc.abstract || '').trim() ||
      `Official ${doc.type || 'Notice'} (${doc.document_number || 'Federal Register'}) published ${doc.publication_date || ''}.`;

    const publishedAtIso = normalizeDateIso(String(doc.publication_date || ''));
    const relevance = evaluateTopicRelevance(
      headline,
      snippet,
      sourceOrg,
      link,
      trustTier,
      publishedAtIso
    );

    items.push({
      headline: headline.slice(0, 220),
      sourceUrl: link,
      publishedAt: publishedAtIso,
      summarySnippet: snippet.slice(0, 650),
      suggestedCategory: relevance.matchedCategory || classifyFinancialCategory(headline, snippet, fallbackCategory),
      relevanceScore: relevance.relevanceScore,
      isRelevant: relevance.isRelevant,
      rejectionReason: relevance.rejectionReason,
      sourceReliabilityTier: relevance.sourceReliabilityTier,
      freshnessStatus: relevance.freshnessStatus,
      freshnessDays: relevance.freshnessDays,
      researchNotes: relevance.researchNotes,
    });
  }
  return items;
}

export function parseTreasuryFiscalRatesJson(
  jsonText: string,
  sourceUrl: string,
  fallbackCategory: FinancialCategoryLabel,
  sourceOrg = 'U.S. Department of the Treasury (Fiscal Data)',
  trustTier?: 'official-gov' | 'reputable-us-media'
): DiscoveredFeedItem[] {
  const parsed = JSON.parse(jsonText) as {
    data?: {
      record_date?: string;
      security_type_desc?: string;
      security_desc?: string;
      avg_interest_rate_amt?: string;
    }[];
  };

  if (!Array.isArray(parsed.data) || parsed.data.length === 0) {
    throw new Error('Unexpected U.S. Treasury Fiscal Data API format.');
  }

  const latestDate = String(parsed.data[0]?.record_date || '').trim();
  const rateSummaries = parsed.data
    .slice(0, 5)
    .map((row) => `${row.security_desc || 'Treasury Security'}: ${row.avg_interest_rate_amt || 'N/A'}%`)
    .join('; ');

  const headline = latestDate
    ? `U.S. Treasury Average Interest Rates Update (${latestDate})`
    : 'U.S. Treasury Average Interest Rates Update';
  const summarySnippet = `Official U.S. Department of the Treasury Fiscal Data benchmark report${latestDate ? ` for ${latestDate}` : ' with no verified reporting date'}. Reported security rates: ${rateSummaries}. Used for consumer context on macro interest rate environments.`;

  const itemUrl = `https://fiscaldata.treasury.gov/datasets/average-interest-rates-treasury-securities/average-interest-rates-on-u-s-treasury-securities${latestDate ? `#${latestDate}` : ''}`;
  const publishedAtIso = normalizeDateIso(latestDate);
  const relevance = evaluateTopicRelevance(
    headline,
    summarySnippet,
    sourceOrg,
    itemUrl,
    trustTier,
    publishedAtIso
  );

  return [
    {
      headline,
      sourceUrl: itemUrl,
      publishedAt: publishedAtIso,
      summarySnippet,
      suggestedCategory: relevance.matchedCategory || classifyFinancialCategory(headline, summarySnippet, fallbackCategory || 'Banking and Savings'),
      relevanceScore: relevance.relevanceScore,
      isRelevant: relevance.isRelevant,
      rejectionReason: relevance.rejectionReason,
      sourceReliabilityTier: relevance.sourceReliabilityTier,
      freshnessStatus: relevance.freshnessStatus,
      freshnessDays: relevance.freshnessDays,
      researchNotes: relevance.researchNotes,
    },
  ];
}

export async function fetchFeedFromSource(
  source: AutopilotSource
): Promise<DiscoveredFeedItem[]> {
  const safeUrl = await validateSafeExternalUrl(source.url);

  if (source.respectRobotsTxt) {
    const robotsCheck = await checkRobotsTxtAllowed(safeUrl);
    if (!robotsCheck.allowed) {
      throw new Error(robotsCheck.reason || 'Blocked by robots.txt policy.');
    }
  }

  let lastErr: Error | null = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const { response, finalUrl } = await safeFetchHttpsWithRedirects(safeUrl.toString(), {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/rss+xml, application/atom+xml, application/xml, application/json, text/xml;q=0.9',
        },
        signal: AbortSignal.timeout(15000),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText} from ${finalUrl.hostname}`);
      }

      const text = await response.text();
      if (!text.trim()) {
        throw new Error('Empty response returned from source feed.');
      }

      if (source.type === 'federal-register-json') {
        return parseFederalRegisterJson(
          text,
          source.defaultCategory,
          source.organization,
          source.trustTier
        );
      }
      if (source.type === 'treasury-fiscal-json') {
        return parseTreasuryFiscalRatesJson(
          text,
          safeUrl.toString(),
          source.defaultCategory,
          source.organization,
          source.trustTier
        );
      }

      const items = parseRssOrAtom(
        text,
        source.defaultCategory,
        source.organization,
        source.trustTier
      );
      if (items.length === 0) {
        throw new Error('No valid RSS/Atom entries with HTTPS URLs found in feed.');
      }
      return items;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 600));
      }
    }
  }

  throw lastErr || new Error('Feed fetch failed.');
}

export interface PublicWebPageSummary {
  url: string;
  title: string;
  metaDescription: string;
  textExcerpt: string;
  fetchedOk: boolean;
  note?: string;
}

function extractHtmlMeta(html: string, attrName: string): string {
  const regex = new RegExp(
    `<meta[^>]+(?:name|property)=["']${attrName}["'][^>]+content=["']([^"']+)["'][^>]*>|<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${attrName}["'][^>]*>`,
    'i'
  );
  const match = regex.exec(html);
  const raw = match?.[1] || match?.[2] || '';
  return decodeXmlEntities(raw).slice(0, 400);
}

/**
 * Safely fetches public company/landing page overview text for the Affiliate Offer Article Builder.
 * Strictly HTTPS-only, blocks private/loopback DNS targets, respects robots.txt, and never follows affiliate tracking URLs.
 */
export async function fetchPublicWebPageSummary(rawUrl: string): Promise<PublicWebPageSummary> {
  const safeUrl = await validateSafeExternalUrl(rawUrl);

  const robots = await checkRobotsTxtAllowed(safeUrl);
  if (!robots.allowed) {
    return {
      url: safeUrl.toString(),
      title: safeUrl.hostname,
      metaDescription: '',
      textExcerpt: '',
      fetchedOk: false,
      note: robots.reason || 'Skipped page fetch to respect robots.txt policy.',
    };
  }

  try {
    const { response: resp, finalUrl } = await safeFetchHttpsWithRedirects(safeUrl.toString(), {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
      },
      signal: AbortSignal.timeout(12000),
    });

    if (!resp.ok) {
      return {
        url: finalUrl.toString(),
        title: finalUrl.hostname,
        metaDescription: '',
        textExcerpt: '',
        fetchedOk: false,
        note: `HTTP ${resp.status} ${resp.statusText} returned by ${finalUrl.hostname}.`,
      };
    }

    const rawHtml = await resp.text();
    const cleanedBody = rawHtml
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ');

    const title = extractTag(rawHtml, 'title') || finalUrl.hostname;
    const metaDescription =
      extractHtmlMeta(rawHtml, 'description') ||
      extractHtmlMeta(rawHtml, 'og:description');
    const textExcerpt = decodeXmlEntities(cleanedBody).slice(0, 4500);

    return {
      url: finalUrl.toString(),
      title: title.slice(0, 200),
      metaDescription,
      textExcerpt,
      fetchedOk: Boolean(textExcerpt || metaDescription),
    };
  } catch (err) {
    return {
      url: safeUrl.toString(),
      title: safeUrl.hostname,
      metaDescription: '',
      textExcerpt: '',
      fetchedOk: false,
      note: err instanceof Error ? err.message : String(err),
    };
  }
}

