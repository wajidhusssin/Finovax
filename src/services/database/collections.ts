import { ProductCategorySlug } from '../../types';
import {
  ApprovalStatus,
  CalendarTask,
  CommissionType,
  ManagedAffiliateNetwork,
  ManagedOffer,
  NetworkApplicationStatus,
  NetworkTrackingMethod,
  OfferStatus,
} from '../../types/dashboard';
import { sanitizeExternalUrl } from '../storageService';

export const FIRESTORE_COLLECTIONS = {
  affiliateOffers: 'affiliateOffers',
  affiliateNetworks: 'affiliateNetworks',
  articles: 'articles',
  campaigns: 'campaigns',
  affiliateClicks: 'affiliateClicks',
  conversions: 'conversions',
  commissions: 'commissions',
  settings: 'settings',
  admins: 'admins',
  contentArticles: 'contentArticles',
  publicArticles: 'publicArticles',
  aiResearchQueue: 'aiResearchQueue',
  aiContentSources: 'aiContentSources',
  aiContentSettings: 'aiContentSettings',
  aiActivityLogs: 'aiActivityLogs',
  aiSchedulerLocks: 'aiSchedulerLocks',
  aiWeeklyQuotas: 'aiWeeklyQuotas',
} as const;

export type FirestoreCollectionName =
  (typeof FIRESTORE_COLLECTIONS)[keyof typeof FIRESTORE_COLLECTIONS];

export interface CollectionBlueprintSummary {
  collection: Exclude<FirestoreCollectionName, 'admins'>;
  entityName: string;
  purpose: string;
  accessPolicy: string;
}

export const PERSISTENT_COLLECTION_BLUEPRINTS: CollectionBlueprintSummary[] = [
  {
    collection: 'affiliateOffers',
    entityName: 'AffiliateOffer',
    purpose: 'Owner-managed product offers, URLs, commission metadata, and demo publish guards.',
    accessPolicy: 'Owner-only read/write via verified Firebase Auth + admins RBAC',
  },
  {
    collection: 'affiliateNetworks',
    entityName: 'AffiliateNetwork',
    purpose: 'Affiliate network integration slots and tracking protocol status.',
    accessPolicy: 'Owner-only read/write via verified Firebase Auth + admins RBAC',
  },
  {
    collection: 'articles',
    entityName: 'Article',
    purpose: 'Editorial drafts and published article records managed in Blog Manager.',
    accessPolicy: 'Owner-only read/write via verified Firebase Auth + admins RBAC',
  },
  {
    collection: 'campaigns',
    entityName: 'Campaign',
    purpose: 'Social and newsletter campaign schedules.',
    accessPolicy: 'Owner-only read/write via verified Firebase Auth + admins RBAC',
  },
  {
    collection: 'affiliateClicks',
    entityName: 'AffiliateClick',
    purpose: 'Append-only outbound click tracking audit records tied to affiliateOffers.',
    accessPolicy: 'Owner-only read/create/delete; immutable once recorded',
  },
  {
    collection: 'conversions',
    entityName: 'Conversion',
    purpose: 'Conversion tracking events linked to existing affiliateOffers.',
    accessPolicy: 'Owner-only access; terminal Approved records locked against tampering',
  },
  {
    collection: 'commissions',
    entityName: 'Commission',
    purpose: 'Commission ledger records (cents USD) linked to conversion events.',
    accessPolicy: 'Owner-only access; terminal Paid records locked against tampering',
  },
  {
    collection: 'settings',
    entityName: 'WorkspaceSetting',
    purpose: 'Compliance notices, default country, and offer publishing safety switches.',
    accessPolicy: 'Owner-only read/write scoped by ownerId',
  },
];

export interface OfferMutationInput {
  providerName: string;
  productName: string;
  categorySlug: ProductCategorySlug;
  affiliateUrl: string;
  commissionType: CommissionType;
  commissionAmount: string;
  country: string;
  approvalStatus: ApprovalStatus;
  status: OfferStatus;
  notes: string;
  isDemoSeed?: boolean;
  publishToPublicSite?: boolean;
  expiresAt?: string | null;
}

export interface AffiliateNetworkDoc {
  id: string;
  ownerId: string;
  name: string;
  verticals: string;
  trackingProtocol: string;
  status: 'Demo Placeholder' | 'Configured' | 'Paused';
  isDemoSeed: boolean;
  updatedAt: string;
}

export interface ArticleDoc {
  id: string;
  ownerId: string;
  slug: string;
  title: string;
  categoryLabel: string;
  status: 'Draft' | 'Published';
  summary: string;
  bodyMarkdown: string;
  isDemoSeed: boolean;
  updatedAt: string;
}

export interface CampaignDoc {
  id: string;
  ownerId: string;
  platform: 'LinkedIn' | 'X / Twitter' | 'YouTube Shorts' | 'Facebook' | 'Newsletter';
  title: string;
  targetCategory: string;
  status: 'Draft' | 'Queued' | 'Paused' | 'Completed';
  scheduledDate: string;
  isDemoSeed: boolean;
  updatedAt: string;
}

export interface AffiliateClickDoc {
  id: string;
  ownerId: string;
  offerId: string;
  categorySlug: string;
  sourcePath: string;
  isDemoSeed: boolean;
  createdAt: string;
}

export interface ConversionDoc {
  id: string;
  ownerId: string;
  offerId: string;
  offerName: string;
  category: string;
  status: 'Approved' | 'Pending' | 'Declined';
  eventDate: string;
  isDemoSeed: boolean;
  updatedAt: string;
}

export interface CommissionDoc {
  id: string;
  ownerId: string;
  conversionId: string;
  amountCents: number;
  currency: 'USD';
  payoutStatus: 'Pending' | 'Paid' | 'Reversed' | 'Demo';
  periodLabel: string;
  isDemoSeed: boolean;
  updatedAt: string;
}

export interface WorkspaceSettingDoc {
  id: string;
  ownerId: string;
  publicDemoNoticeEnabled: boolean;
  autoPublishOffersEnabled: boolean;
  defaultCountry: string;
  updatedAt: string;
}

export interface DatabaseOperationResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  storageMode: 'demo-local' | 'firestore';
}

export const FIELD_LIMITS = {
  idMax: 128,
  providerNameMax: 120,
  productNameMax: 160,
  affiliateUrlMax: 500,
  commissionAmountMax: 64,
  countryMax: 64,
  notesMax: 1000,
} as const;

const VALID_CATEGORIES: ProductCategorySlug[] = [
  'credit-cards',
  'personal-loans',
  'business-loans',
  'mortgages',
  'auto-loans',
  'insurance',
  'credit-building',
  'banking-savings',
];

const VALID_COMMISSION_TYPES: CommissionType[] = [
  'CPA',
  'CPL',
  'RevShare',
  'Flat Fee',
  'Sample / TBD',
];

const VALID_APPROVAL_STATUSES: ApprovalStatus[] = [
  'Approved',
  'Pending',
  'In Review',
  'Rejected',
  'Sample',
];

const VALID_OFFER_STATUSES: OfferStatus[] = ['Active', 'Inactive'];

export function validateAndSanitizeOfferInput(
  input: OfferMutationInput
): { ok: true; sanitized: OfferMutationInput } | { ok: false; error: string } {
  const providerName = input.providerName.trim().slice(0, FIELD_LIMITS.providerNameMax);
  const productName = input.productName.trim().slice(0, FIELD_LIMITS.productNameMax);
  const commissionAmount = input.commissionAmount
    .trim()
    .slice(0, FIELD_LIMITS.commissionAmountMax);
  const country = input.country.trim().slice(0, FIELD_LIMITS.countryMax);
  const notes = input.notes.trim().slice(0, FIELD_LIMITS.notesMax);

  if (!providerName) {
    return { ok: false, error: 'Provider name is required.' };
  }
  if (!productName) {
    return { ok: false, error: 'Product name is required.' };
  }
  if (!VALID_CATEGORIES.includes(input.categorySlug)) {
    return { ok: false, error: 'Invalid product category selected.' };
  }

  const safeUrl = sanitizeExternalUrl(input.affiliateUrl);
  if (!safeUrl || safeUrl.length > FIELD_LIMITS.affiliateUrlMax) {
    return {
      ok: false,
      error: 'Affiliate URL must be a valid http:// or https:// address under 500 characters.',
    };
  }

  if (!VALID_COMMISSION_TYPES.includes(input.commissionType)) {
    return { ok: false, error: 'Invalid commission type.' };
  }
  if (!commissionAmount) {
    return { ok: false, error: 'Commission amount (or sample label) is required.' };
  }
  if (country.length < 2) {
    return { ok: false, error: 'Country must be at least 2 characters.' };
  }
  if (!VALID_APPROVAL_STATUSES.includes(input.approvalStatus)) {
    return { ok: false, error: 'Invalid approval status.' };
  }
  if (!VALID_OFFER_STATUSES.includes(input.status)) {
    return { ok: false, error: 'Invalid active/inactive status.' };
  }

  const isDemoSeed = Boolean(input.isDemoSeed);
  // Requirement 12: never publish demo products or activate real offers automatically
  const publishToPublicSite = isDemoSeed ? false : Boolean(input.publishToPublicSite);

  return {
    ok: true,
    sanitized: {
      providerName,
      productName,
      categorySlug: input.categorySlug,
      affiliateUrl: safeUrl,
      commissionType: input.commissionType,
      commissionAmount,
      country,
      approvalStatus: input.approvalStatus,
      status: input.status,
      notes,
      isDemoSeed,
      publishToPublicSite,
    },
  };
}

export function isValidFirestoreId(id: string): boolean {
  return id.length >= 1 && id.length <= FIELD_LIMITS.idMax && /^[a-zA-Z0-9_-]+$/.test(id);
}

export function formatIsoDateOrTimestamp(value: unknown): string {
  if (typeof value === 'string' && value.length >= 10) {
    return value.slice(0, 10);
  }
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

export function normalizeManagedOfferFromDoc(id: string, data: Record<string, unknown>): ManagedOffer {
  const categorySlug = VALID_CATEGORIES.includes(data.categorySlug as ProductCategorySlug)
    ? (data.categorySlug as ProductCategorySlug)
    : 'credit-cards';
  const commissionType = VALID_COMMISSION_TYPES.includes(data.commissionType as CommissionType)
    ? (data.commissionType as CommissionType)
    : 'Sample / TBD';
  const approvalStatus = VALID_APPROVAL_STATUSES.includes(data.approvalStatus as ApprovalStatus)
    ? (data.approvalStatus as ApprovalStatus)
    : 'Pending';
  const status: OfferStatus = data.status === 'Inactive' ? 'Inactive' : 'Active';

  return {
    id,
    providerName: String(data.providerName ?? '').trim(),
    productName: String(data.productName ?? '').trim(),
    categorySlug,
    affiliateUrl: sanitizeExternalUrl(String(data.affiliateUrl ?? '')) || '',
    commissionType,
    commissionAmount: String(data.commissionAmount ?? '').trim(),
    country: String(data.country ?? 'United States').trim(),
    approvalStatus,
    status,
    notes: String(data.notes ?? '').trim(),
    isDemoSeed: Boolean(data.isDemoSeed),
    updatedAt: formatIsoDateOrTimestamp(data.updatedAt),
    expiresAt: typeof data.expiresAt === 'string' && data.expiresAt.trim() ? data.expiresAt.trim() : null,
  };
}

const DEMO_LABEL_PATTERN = /\b(sample|demo|placeholder|illustrative)\b/i;

export function isGenuinePublicOffer(offer: ManagedOffer): boolean {
  if (offer.isDemoSeed) return false;
  if (offer.status !== 'Active') return false;
  if (offer.approvalStatus !== 'Approved') return false;
  if (offer.expiresAt) {
    const expMs = Date.parse(offer.expiresAt);
    if (Number.isFinite(expMs) && expMs <= Date.now()) {
      return false;
    }
  }

  const provider = offer.providerName.trim();
  const product = offer.productName.trim();
  if (!provider || !product) return false;
  if (DEMO_LABEL_PATTERN.test(provider) || DEMO_LABEL_PATTERN.test(product)) {
    return false;
  }

  const safeUrl = sanitizeExternalUrl(offer.affiliateUrl);
  if (!safeUrl) return false;
  try {
    const hostname = new URL(safeUrl).hostname.toLowerCase();
    if (
      hostname === 'example.com' ||
      hostname.endsWith('.example.com') ||
      hostname === 'example.org' ||
      hostname.endsWith('.example.org') ||
      hostname === 'example.net' ||
      hostname.endsWith('.example.net') ||
      hostname === 'localhost'
    ) {
      return false;
    }
  } catch {
    return false;
  }

  return true;
}

export interface NetworkMutationInput {
  name: string;
  officialWebsite: string;
  dashboardUrl: string;
  supportedCategories: ProductCategorySlug[];
  country: string;
  applicationStatus: NetworkApplicationStatus;
  trackingMethod: NetworkTrackingMethod;
  notes: string;
  isDemoSeed?: boolean;
}

export const NETWORK_FIELD_LIMITS = {
  nameMax: 120,
  countryMax: 40,
  urlMax: 150,
  notesMax: 130,
  firestoreVerticalsMax: 240,
  firestoreTrackingMax: 160,
} as const;

export const VALID_NETWORK_STATUSES: NetworkApplicationStatus[] = [
  'Researching',
  'Applied',
  'Approved',
  'Rejected',
  'Inactive',
];

export const VALID_NETWORK_TRACKING_METHODS: NetworkTrackingMethod[] = [
  'Affiliate Link / SubID Parameter',
  'Server-to-Server Postback (Planned)',
  'Redirect / Referral URL Tracking',
  'Manual Network Portal Reporting',
  'Not Configured Yet',
];

const CATEGORY_TO_SHORT_CODE: Record<ProductCategorySlug, string> = {
  'credit-cards': 'cc',
  'personal-loans': 'pl',
  'business-loans': 'bl',
  mortgages: 'mg',
  'auto-loans': 'al',
  insurance: 'in',
  'credit-building': 'cb',
  'banking-savings': 'bs',
};

const SHORT_CODE_TO_CATEGORY: Record<string, ProductCategorySlug> = {
  cc: 'credit-cards',
  pl: 'personal-loans',
  bl: 'business-loans',
  mg: 'mortgages',
  al: 'auto-loans',
  in: 'insurance',
  cb: 'credit-building',
  bs: 'banking-savings',
};

const TRACKING_TO_CODE: Record<NetworkTrackingMethod, string> = {
  'Affiliate Link / SubID Parameter': 'subid',
  'Server-to-Server Postback (Planned)': 's2s',
  'Redirect / Referral URL Tracking': 'redirect',
  'Manual Network Portal Reporting': 'manual',
  'Not Configured Yet': 'none',
};

const CODE_TO_TRACKING: Record<string, NetworkTrackingMethod> = {
  subid: 'Affiliate Link / SubID Parameter',
  s2s: 'Server-to-Server Postback (Planned)',
  redirect: 'Redirect / Referral URL Tracking',
  manual: 'Manual Network Portal Reporting',
  none: 'Not Configured Yet',
};

export interface EncodedAffiliateNetworkPayload {
  name: string;
  verticals: string;
  trackingProtocol: string;
  status: AffiliateNetworkDoc['status'];
  isDemoSeed: boolean;
}

export function encodeAffiliateNetworkForFirestore(
  sanitized: NetworkMutationInput
): { ok: true; encoded: EncodedAffiliateNetworkPayload } | { ok: false; error: string } {
  const categoryCodes = sanitized.supportedCategories
    .map((slug) => CATEGORY_TO_SHORT_CODE[slug])
    .filter(Boolean)
    .join(',');
  const tmCode = TRACKING_TO_CODE[sanitized.trackingMethod] || 'none';

  const baseVerticals: Record<string, unknown> = {
    v: 1,
    k: categoryCodes,
    co: sanitized.country,
    st: sanitized.applicationStatus,
    w: sanitized.officialWebsite,
  };

  let verticalsStr = JSON.stringify(baseVerticals);
  let trackingStr = JSON.stringify({
    v: 1,
    tm: tmCode,
    ...(sanitized.dashboardUrl ? { d: sanitized.dashboardUrl } : {}),
    ...(sanitized.notes ? { n: sanitized.notes } : {}),
  });

  // If trackingProtocol exceeds 160 chars because both dashboardUrl and notes are present,
  // relocate dashboardUrl into verticals if space allows so both fields obey firestore.rules limits.
  if (trackingStr.length > NETWORK_FIELD_LIMITS.firestoreTrackingMax && sanitized.dashboardUrl) {
    const altVerticals = JSON.stringify({
      ...baseVerticals,
      d: sanitized.dashboardUrl,
    });
    const altTracking = JSON.stringify({
      v: 1,
      tm: tmCode,
      ...(sanitized.notes ? { n: sanitized.notes } : {}),
    });
    if (
      altVerticals.length <= NETWORK_FIELD_LIMITS.firestoreVerticalsMax &&
      altTracking.length <= NETWORK_FIELD_LIMITS.firestoreTrackingMax
    ) {
      verticalsStr = altVerticals;
      trackingStr = altTracking;
    }
  }

  if (verticalsStr.length > NETWORK_FIELD_LIMITS.firestoreVerticalsMax) {
    return {
      ok: false,
      error:
        'Official Website URL and network metadata exceed Firestore field limit (240 chars). Please use a shorter website URL or country label.',
    };
  }

  if (trackingStr.length > NETWORK_FIELD_LIMITS.firestoreTrackingMax) {
    return {
      ok: false,
      error:
        'Dashboard URL and internal notes exceed Firestore field limit (160 chars). Please shorten the notes or dashboard URL.',
    };
  }

  const firestoreStatus: AffiliateNetworkDoc['status'] =
    sanitized.applicationStatus === 'Inactive'
      ? 'Paused'
      : sanitized.isDemoSeed
      ? 'Demo Placeholder'
      : 'Configured';

  return {
    ok: true,
    encoded: {
      name: sanitized.name,
      verticals: verticalsStr,
      trackingProtocol: trackingStr,
      status: firestoreStatus,
      isDemoSeed: Boolean(sanitized.isDemoSeed),
    },
  };
}

export function validateAndSanitizeNetworkInput(
  input: NetworkMutationInput
):
  | { ok: true; sanitized: NetworkMutationInput; encoded: EncodedAffiliateNetworkPayload }
  | { ok: false; error: string } {
  const name = input.name.trim().slice(0, NETWORK_FIELD_LIMITS.nameMax);
  const country = input.country.trim().slice(0, NETWORK_FIELD_LIMITS.countryMax);
  const notes = input.notes.trim().slice(0, NETWORK_FIELD_LIMITS.notesMax);

  if (!name) {
    return { ok: false, error: 'Network name is required.' };
  }

  const safeWebsite = sanitizeExternalUrl(input.officialWebsite);
  if (!safeWebsite || safeWebsite.length > NETWORK_FIELD_LIMITS.urlMax) {
    return {
      ok: false,
      error: `Official website must be a valid http:// or https:// URL under ${NETWORK_FIELD_LIMITS.urlMax} characters.`,
    };
  }

  let safeDashboardUrl = '';
  if (input.dashboardUrl.trim()) {
    const parsedDash = sanitizeExternalUrl(input.dashboardUrl);
    if (!parsedDash || parsedDash.length > NETWORK_FIELD_LIMITS.urlMax) {
      return {
        ok: false,
        error: `Affiliate dashboard URL must be a valid http:// or https:// URL under ${NETWORK_FIELD_LIMITS.urlMax} characters.`,
      };
    }
    safeDashboardUrl = parsedDash;
  }

  const uniqueCategories = Array.from(
    new Set(input.supportedCategories.filter((slug) => VALID_CATEGORIES.includes(slug)))
  );
  if (uniqueCategories.length === 0) {
    return { ok: false, error: 'Select at least one supported financial category.' };
  }

  if (country.length < 2) {
    return { ok: false, error: 'Country must be at least 2 characters.' };
  }

  if (!VALID_NETWORK_STATUSES.includes(input.applicationStatus)) {
    return { ok: false, error: 'Select a valid application status.' };
  }

  if (!VALID_NETWORK_TRACKING_METHODS.includes(input.trackingMethod)) {
    return { ok: false, error: 'Select a valid tracking method.' };
  }

  const sanitized: NetworkMutationInput = {
    name,
    officialWebsite: safeWebsite,
    dashboardUrl: safeDashboardUrl,
    supportedCategories: uniqueCategories,
    country,
    applicationStatus: input.applicationStatus,
    trackingMethod: input.trackingMethod,
    notes,
    isDemoSeed: Boolean(input.isDemoSeed),
  };

  const encodedResult = encodeAffiliateNetworkForFirestore(sanitized);
  if (!encodedResult.ok) {
    return { ok: false, error: encodedResult.error };
  }

  return {
    ok: true,
    sanitized,
    encoded: encodedResult.encoded,
  };
}

function tryParseJsonRecord(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === 'object' && (parsed as Record<string, unknown>).v === 1) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizeManagedNetworkFromDoc(
  id: string,
  data: Record<string, unknown>
): ManagedAffiliateNetwork {
  const rawVerticals = String(data.verticals ?? '');
  const rawTracking = String(data.trackingProtocol ?? '');
  const rawStatus = String(data.status ?? '');
  const vJson = tryParseJsonRecord(rawVerticals);
  const tJson = tryParseJsonRecord(rawTracking);

  let supportedCategories: ProductCategorySlug[] = [];
  if (vJson && typeof vJson.k === 'string') {
    supportedCategories = vJson.k
      .split(',')
      .map((code) => SHORT_CODE_TO_CATEGORY[code.trim()])
      .filter((slug): slug is ProductCategorySlug => Boolean(slug));
  } else {
    const lowerV = rawVerticals.toLowerCase();
    supportedCategories = VALID_CATEGORIES.filter((slug) =>
      slug.split('-').every((token) => lowerV.includes(token))
    );
  }
  if (supportedCategories.length === 0) {
    supportedCategories = ['credit-cards'];
  }

  const applicationStatus: NetworkApplicationStatus =
    vJson && VALID_NETWORK_STATUSES.includes(vJson.st as NetworkApplicationStatus)
      ? (vJson.st as NetworkApplicationStatus)
      : rawStatus === 'Paused'
      ? 'Inactive'
      : 'Researching';

  const trackingMethod: NetworkTrackingMethod =
    tJson && typeof tJson.tm === 'string' && CODE_TO_TRACKING[tJson.tm]
      ? CODE_TO_TRACKING[tJson.tm]
      : rawTracking.toLowerCase().includes('postback')
      ? 'Server-to-Server Postback (Planned)'
      : rawTracking.toLowerCase().includes('subid')
      ? 'Affiliate Link / SubID Parameter'
      : 'Not Configured Yet';

  const officialWebsite =
    (vJson && typeof vJson.w === 'string' && sanitizeExternalUrl(vJson.w)) ||
    'https://example.com';

  const rawDash =
    (tJson && typeof tJson.d === 'string' ? tJson.d : '') ||
    (vJson && typeof vJson.d === 'string' ? vJson.d : '');
  const dashboardUrl = rawDash ? sanitizeExternalUrl(rawDash) || '' : '';

  const notes =
    tJson && typeof tJson.n === 'string'
      ? tJson.n
      : !vJson && !tJson && rawTracking
      ? `Legacy protocol note: ${rawTracking}`.slice(0, NETWORK_FIELD_LIMITS.notesMax)
      : '';

  const country =
    vJson && typeof vJson.co === 'string' && vJson.co.trim()
      ? vJson.co.trim()
      : 'United States';

  const isDemoSeed =
    typeof data.isDemoSeed === 'boolean'
      ? data.isDemoSeed
      : rawStatus === 'Demo Placeholder';

  return {
    id,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
    name: String(data.name ?? 'Unnamed Network'),
    officialWebsite,
    dashboardUrl,
    supportedCategories,
    country,
    applicationStatus,
    trackingMethod,
    notes,
    isDemoSeed,
    updatedAt: formatIsoDateOrTimestamp(data.updatedAt),
  };
}

export interface ArticleDraftMutationInput {
  title: string;
  categoryLabel: string;
  summary?: string;
  bodyMarkdown?: string;
}

export const ARTICLE_FIELD_LIMITS = {
  titleMin: 3,
  titleMax: 200,
  categoryMax: 80,
  slugMax: 160,
  summaryMax: 1200,
  bodyMarkdownMax: 25000,
} as const;

export function buildValidArticleSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140)
    .replace(/-+$/g, '');
  return base || `article-draft-${Date.now()}`;
}

export function validateAndSanitizeArticleDraftInput(
  input: ArticleDraftMutationInput,
  allowedCategories?: string[]
):
  | {
      ok: true;
      sanitized: {
        title: string;
        slug: string;
        categoryLabel: string;
        status: 'Draft';
        summary: string;
        bodyMarkdown: string;
      };
    }
  | { ok: false; error: string } {
  const title = input.title.trim();
  const categoryLabel = input.categoryLabel.trim();

  if (!title) {
    return { ok: false, error: 'Please enter an article title before adding a draft.' };
  }
  if (title.length < ARTICLE_FIELD_LIMITS.titleMin) {
    return {
      ok: false,
      error: `Article title must be at least ${ARTICLE_FIELD_LIMITS.titleMin} characters long.`,
    };
  }
  if (title.length > ARTICLE_FIELD_LIMITS.titleMax) {
    return {
      ok: false,
      error: `Article title must be ${ARTICLE_FIELD_LIMITS.titleMax} characters or fewer.`,
    };
  }

  if (!categoryLabel) {
    return { ok: false, error: 'Please select an article category.' };
  }
  if (
    allowedCategories &&
    allowedCategories.length > 0 &&
    !allowedCategories.includes(categoryLabel)
  ) {
    return { ok: false, error: 'Please select a valid financial category.' };
  }
  if (categoryLabel.length > ARTICLE_FIELD_LIMITS.categoryMax) {
    return {
      ok: false,
      error: `Category label must be ${ARTICLE_FIELD_LIMITS.categoryMax} characters or fewer.`,
    };
  }

  const safeSummary = (
    input.summary?.trim() ||
    `Owner workspace draft in ${categoryLabel} (not published automatically).`
  ).slice(0, ARTICLE_FIELD_LIMITS.summaryMax);

  const safeBody = (input.bodyMarkdown?.trim() || safeSummary).slice(
    0,
    ARTICLE_FIELD_LIMITS.bodyMarkdownMax
  );

  return {
    ok: true,
    sanitized: {
      title,
      slug: buildValidArticleSlug(title),
      categoryLabel,
      status: 'Draft',
      summary: safeSummary,
      bodyMarkdown: safeBody,
    },
  };
}

export interface CalendarTaskMutationInput {
  title: string;
  date: string;
  channel: CalendarTask['channel'];
}

export const CALENDAR_TASK_FIELD_LIMITS = {
  titleMin: 3,
  titleMax: 200,
  dateMin: 10,
  dateMax: 32,
} as const;

export const VALID_CALENDAR_CHANNELS: CalendarTask['channel'][] = [
  'Blog',
  'Comparison Page',
  'Newsletter',
  'Social',
];

export const CALENDAR_CATEGORY_PREFIX = 'Calendar:';

export function isValidIsoDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = value.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

export function validateAndSanitizeCalendarTaskInput(
  input: CalendarTaskMutationInput
):
  | {
      ok: true;
      sanitized: {
        title: string;
        date: string;
        channel: CalendarTask['channel'];
      };
    }
  | { ok: false; error: string } {
  const title = input.title.trim();
  const date = input.date.trim();
  const channel = input.channel;

  if (!title) {
    return { ok: false, error: 'Please enter a task description before adding a task.' };
  }
  if (title.length < CALENDAR_TASK_FIELD_LIMITS.titleMin) {
    return {
      ok: false,
      error: `Task description must be at least ${CALENDAR_TASK_FIELD_LIMITS.titleMin} characters long.`,
    };
  }
  if (title.length > CALENDAR_TASK_FIELD_LIMITS.titleMax) {
    return {
      ok: false,
      error: `Task description must be ${CALENDAR_TASK_FIELD_LIMITS.titleMax} characters or fewer.`,
    };
  }

  if (!date || !isValidIsoDateString(date)) {
    return { ok: false, error: 'Please select a valid Target Date (YYYY-MM-DD).' };
  }

  if (!VALID_CALENDAR_CHANNELS.includes(channel)) {
    return { ok: false, error: 'Please select a valid marketing channel.' };
  }

  return {
    ok: true,
    sanitized: {
      title,
      date,
      channel,
    },
  };
}

export function calendarChannelToCampaignPlatform(
  channel: CalendarTask['channel']
): CampaignDoc['platform'] {
  if (channel === 'Social') {
    return 'LinkedIn';
  }
  return 'Newsletter';
}

export function calendarStatusToCampaignStatus(
  status: CalendarTask['status']
): CampaignDoc['status'] {
  if (status === 'Ready') return 'Queued';
  if (status === 'Completed') return 'Completed';
  return 'Draft';
}

export function campaignStatusToCalendarStatus(
  status: string
): CalendarTask['status'] {
  if (status === 'Queued') return 'Ready';
  if (status === 'Completed') return 'Completed';
  return 'Planned';
}

export function decodeCampaignDocToCalendarTask(
  id: string,
  data: Record<string, unknown>
): CalendarTask | null {
  const rawCategory = typeof data.targetCategory === 'string' ? data.targetCategory : '';
  if (!rawCategory.startsWith(CALENDAR_CATEGORY_PREFIX)) {
    return null;
  }

  const rawChannel = rawCategory.slice(CALENDAR_CATEGORY_PREFIX.length) as CalendarTask['channel'];
  const channel = VALID_CALENDAR_CHANNELS.includes(rawChannel) ? rawChannel : 'Blog';

  return {
    id,
    date: String(data.scheduledDate ?? ''),
    title: String(data.title ?? ''),
    channel,
    status: campaignStatusToCalendarStatus(String(data.status ?? 'Draft')),
  };
}

export interface CampaignMutationInput {
  platform: CampaignDoc['platform'];
  title: string;
  targetCategory: string;
  scheduledDate: string;
  status?: CampaignDoc['status'];
}

export const CAMPAIGN_FIELD_LIMITS = {
  titleMin: 3,
  titleMax: 200,
  categoryMin: 2,
  categoryMax: 80,
} as const;

export const VALID_CAMPAIGN_PLATFORMS: CampaignDoc['platform'][] = [
  'LinkedIn',
  'X / Twitter',
  'YouTube Shorts',
  'Facebook',
  'Newsletter',
];

export const VALID_CAMPAIGN_STATUSES: CampaignDoc['status'][] = [
  'Draft',
  'Queued',
  'Paused',
  'Completed',
];

export function validateAndSanitizeCampaignInput(
  input: CampaignMutationInput
):
  | {
      ok: true;
      sanitized: {
        platform: CampaignDoc['platform'];
        title: string;
        targetCategory: string;
        scheduledDate: string;
        status: CampaignDoc['status'];
      };
    }
  | { ok: false; error: string } {
  const title = input.title.trim();
  const targetCategory = input.targetCategory.trim();
  const scheduledDate = input.scheduledDate.trim();
  const platform = input.platform;
  const status = input.status ?? 'Draft';

  if (!title) {
    return { ok: false, error: 'Please enter a campaign post concept before saving.' };
  }
  if (title.length < CAMPAIGN_FIELD_LIMITS.titleMin) {
    return {
      ok: false,
      error: `Campaign post concept must be at least ${CAMPAIGN_FIELD_LIMITS.titleMin} characters long.`,
    };
  }
  if (title.length > CAMPAIGN_FIELD_LIMITS.titleMax) {
    return {
      ok: false,
      error: `Campaign post concept must be ${CAMPAIGN_FIELD_LIMITS.titleMax} characters or fewer.`,
    };
  }

  if (!VALID_CAMPAIGN_PLATFORMS.includes(platform)) {
    return { ok: false, error: 'Please select a valid social platform.' };
  }

  if (!targetCategory || targetCategory.length < CAMPAIGN_FIELD_LIMITS.categoryMin) {
    return {
      ok: false,
      error: 'Please enter or select a valid target category.',
    };
  }
  if (targetCategory.length > CAMPAIGN_FIELD_LIMITS.categoryMax) {
    return {
      ok: false,
      error: `Target category must be ${CAMPAIGN_FIELD_LIMITS.categoryMax} characters or fewer.`,
    };
  }
  if (targetCategory.startsWith(CALENDAR_CATEGORY_PREFIX)) {
    return {
      ok: false,
      error: 'Target category cannot use the reserved Calendar: prefix.',
    };
  }

  if (!scheduledDate || !isValidIsoDateString(scheduledDate)) {
    return { ok: false, error: 'Please select a valid Scheduled Date (YYYY-MM-DD).' };
  }

  if (!VALID_CAMPAIGN_STATUSES.includes(status)) {
    return { ok: false, error: 'Please select a valid campaign status.' };
  }

  return {
    ok: true,
    sanitized: {
      platform,
      title,
      targetCategory,
      scheduledDate,
      status,
    },
  };
}

export interface PreparedTrackingPath {
  relativePath: string;
  valid: boolean;
  reason?: string;
}

/**
 * Prepares a deterministic, server-ready redirect tracking path (/go/{offerId}?category={slug})
 * validated against Firestore offer ID and category slug rules.
 */
export function buildAffiliateTrackingPath(
  offerId: string,
  categorySlug: ProductCategorySlug,
  affiliateUrl: string
): PreparedTrackingPath {
  const safeSlug = VALID_CATEGORIES.includes(categorySlug)
    ? categorySlug
    : 'credit-cards';

  if (!isValidFirestoreId(offerId)) {
    return {
      relativePath: '/go/invalid-offer-id',
      valid: false,
      reason: 'Offer ID contains invalid characters for redirect routing.',
    };
  }

  const safeUrl = sanitizeExternalUrl(affiliateUrl);
  if (!safeUrl) {
    return {
      relativePath: `/go/${offerId}?category=${encodeURIComponent(safeSlug)}`,
      valid: false,
      reason: 'Destination URL must be a valid http:// or https:// address.',
    };
  }

  return {
    relativePath: `/go/${offerId}?category=${encodeURIComponent(safeSlug)}`,
    valid: true,
  };
}

export function parseReliableYearMonth(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const fullDateMatch = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(trimmed);
  if (fullDateMatch) {
    const year = Number(fullDateMatch[1]);
    const month = Number(fullDateMatch[2]);
    const day = Number(fullDateMatch[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
      parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() === month - 1 &&
      parsed.getUTCDate() === day
    ) {
      return `${fullDateMatch[1]}-${fullDateMatch[2]}`;
    }
    return null;
  }

  const ymMatch = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(trimmed);
  return ymMatch ? `${ymMatch[1]}-${ymMatch[2]}` : null;
}

export function formatUsdCents(cents: number): string {
  const safeCents = Number.isFinite(cents) ? cents : 0;
  return (safeCents / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
  });
}

export interface MonthlyPerformanceSummaryRow {
  monthKey: string;
  clicks: number;
  conversions: number;
  approvedConversions: number;
  pendingCents: number;
  paidCents: number;
}

export interface RealCommissionReportSummary {
  genuineCommissions: CommissionDoc[];
  genuineConversions: ConversionDoc[];
  genuineClicks: AffiliateClickDoc[];
  pendingCents: number;
  paidCents: number;
  reversedCents: number;
  pendingCount: number;
  paidCount: number;
  reversedCount: number;
  monthlyRows: MonthlyPerformanceSummaryRow[];
  unattributedDateRecordsCount: number;
}

export function buildCommissionReportSummary(params: {
  commissions: CommissionDoc[];
  conversions: ConversionDoc[];
  affiliateClicks: AffiliateClickDoc[];
}): RealCommissionReportSummary {
  const genuineCommissions = params.commissions.filter(
    (c) => !c.isDemoSeed && c.payoutStatus !== 'Demo'
  );
  const genuineConversions = params.conversions.filter((c) => !c.isDemoSeed);
  const genuineClicks = params.affiliateClicks.filter((c) => !c.isDemoSeed);

  let pendingCents = 0;
  let paidCents = 0;
  let reversedCents = 0;
  let pendingCount = 0;
  let paidCount = 0;
  let reversedCount = 0;

  for (const comm of genuineCommissions) {
    const amount = Number.isFinite(comm.amountCents) ? Math.max(0, Math.round(comm.amountCents)) : 0;
    if (comm.payoutStatus === 'Pending') {
      pendingCents += amount;
      pendingCount += 1;
    } else if (comm.payoutStatus === 'Paid') {
      paidCents += amount;
      paidCount += 1;
    } else if (comm.payoutStatus === 'Reversed') {
      reversedCents += amount;
      reversedCount += 1;
    }
  }

  const conversionById = new Map<string, ConversionDoc>();
  for (const conv of genuineConversions) {
    conversionById.set(conv.id, conv);
  }

  const monthlyMap = new Map<string, MonthlyPerformanceSummaryRow>();
  let unattributedDateRecordsCount = 0;

  const ensureMonth = (monthKey: string): MonthlyPerformanceSummaryRow => {
    const existing = monthlyMap.get(monthKey);
    if (existing) return existing;
    const created: MonthlyPerformanceSummaryRow = {
      monthKey,
      clicks: 0,
      conversions: 0,
      approvedConversions: 0,
      pendingCents: 0,
      paidCents: 0,
    };
    monthlyMap.set(monthKey, created);
    return created;
  };

  for (const click of genuineClicks) {
    const monthKey = parseReliableYearMonth(click.createdAt);
    if (!monthKey) {
      unattributedDateRecordsCount += 1;
      continue;
    }
    ensureMonth(monthKey).clicks += 1;
  }

  for (const conv of genuineConversions) {
    const monthKey = parseReliableYearMonth(conv.eventDate);
    if (!monthKey) {
      unattributedDateRecordsCount += 1;
      continue;
    }
    const row = ensureMonth(monthKey);
    row.conversions += 1;
    if (conv.status === 'Approved') {
      row.approvedConversions += 1;
    }
  }

  for (const comm of genuineCommissions) {
    const linkedConv = conversionById.get(comm.conversionId);
    const monthKey =
      parseReliableYearMonth(comm.periodLabel) ||
      (linkedConv ? parseReliableYearMonth(linkedConv.eventDate) : null) ||
      parseReliableYearMonth(comm.updatedAt);

    if (!monthKey) {
      unattributedDateRecordsCount += 1;
      continue;
    }
    const row = ensureMonth(monthKey);
    const amount = Number.isFinite(comm.amountCents) ? Math.max(0, Math.round(comm.amountCents)) : 0;
    if (comm.payoutStatus === 'Pending') {
      row.pendingCents += amount;
    } else if (comm.payoutStatus === 'Paid') {
      row.paidCents += amount;
    }
  }

  const monthlyRows = Array.from(monthlyMap.values()).sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey)
  );

  return {
    genuineCommissions,
    genuineConversions,
    genuineClicks,
    pendingCents,
    paidCents,
    reversedCents,
    pendingCount,
    paidCount,
    reversedCount,
    monthlyRows,
    unattributedDateRecordsCount,
  };
}

function escapeCsvCell(value: string): string {
  const safeValue = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safeValue)) {
    return `"${safeValue.replace(/"/g, '""')}"`;
  }
  return safeValue;
}

export function buildRealCommissionsCsv(
  commissions: CommissionDoc[],
  conversions: ConversionDoc[]
): string {
  const genuineCommissions = commissions.filter(
    (c) => !c.isDemoSeed && c.payoutStatus !== 'Demo'
  );
  const conversionById = new Map<string, ConversionDoc>(
    conversions.filter((c) => !c.isDemoSeed).map((c) => [c.id, c])
  );

  const headers = [
    'CommissionID',
    'ConversionID',
    'PeriodLabel',
    'OfferName',
    'Category',
    'ConversionEventDate',
    'AmountUSD',
    'Currency',
    'PayoutStatus',
    'UpdatedAt',
  ];

  const lines = genuineCommissions.map((comm) => {
    const conv = conversionById.get(comm.conversionId);
    const amountUsd = (Math.max(0, comm.amountCents) / 100).toFixed(2);
    return [
      comm.id,
      comm.conversionId,
      comm.periodLabel,
      conv?.offerName ?? '',
      conv?.category ?? '',
      conv?.eventDate ?? '',
      amountUsd,
      comm.currency || 'USD',
      comm.payoutStatus,
      comm.updatedAt,
    ]
      .map((cell) => escapeCsvCell(String(cell)))
      .join(',');
  });

  return [headers.join(','), ...lines].join('\n');
}

