import {
  AutopilotArticleDraft,
  AutopilotOverviewResponse,
  AutopilotSource,
  ResearchQueueItem,
} from '../services/autopilotService';
import { ManagedOffer } from '../types/dashboard';

export interface OfferExpiryAlertItem {
  draft: AutopilotArticleDraft;
  reason: 'expired' | 'expiring-soon' | 'paused';
  expiresAt: string | null;
  daysUntilExpiry: number | null;
}

export interface AffiliateOfferAlertSummary {
  totalOffers: number;
  activeOffers: number;
  inactiveOffers: ManagedOffer[];
  pendingApprovalOffers: ManagedOffer[];
  expiredOrPausedDrafts: OfferExpiryAlertItem[];
  expiringSoonDrafts: OfferExpiryAlertItem[];
  totalAttentionCount: number;
}

export interface QualityAndValidationSummary {
  totalDrafts: number;
  averageScore: number | null;
  passingDraftsCount: number;
  failingDrafts: AutopilotArticleDraft[];
  warningDrafts: AutopilotArticleDraft[];
  failedResearchItems: ResearchQueueItem[];
  errorSources: AutopilotSource[];
  totalAlertCount: number;
}

export type AutopilotSubTab =
  | 'overview'
  | 'offer-builder'
  | 'manual-publisher'
  | 'sources'
  | 'research'
  | 'drafts'
  | 'calendar'
  | 'settings-logs';

const DAY_MS = 24 * 60 * 60 * 1000;

export function getOfferExpiryStatus(
  draft: AutopilotArticleDraft,
  pausedOfferIds: string[] = [],
  nowMs: number = Date.now()
): {
  isPaused: boolean;
  isExpired: boolean;
  isExpiringSoon: boolean;
  daysUntilExpiry: number | null;
} {
  const meta = draft.offerMeta;
  if (!meta) {
    return {
      isPaused: false,
      isExpired: false,
      isExpiringSoon: false,
      daysUntilExpiry: null,
    };
  }

  const isPaused = Boolean(
    meta.offerExpiredOrPaused ||
      (meta.linkedOfferId && pausedOfferIds.includes(meta.linkedOfferId))
  );

  if (!meta.offerExpiresAt) {
    return {
      isPaused,
      isExpired: false,
      isExpiringSoon: false,
      daysUntilExpiry: null,
    };
  }

  const expiryMs = new Date(meta.offerExpiresAt).getTime();
  if (Number.isNaN(expiryMs)) {
    return {
      isPaused,
      isExpired: false,
      isExpiringSoon: false,
      daysUntilExpiry: null,
    };
  }

  const diffMs = expiryMs - nowMs;
  const daysUntilExpiry = Math.ceil(diffMs / DAY_MS);
  const isExpired = diffMs <= 0;
  const isExpiringSoon = !isExpired && diffMs <= 3 * DAY_MS;

  return {
    isPaused,
    isExpired,
    isExpiringSoon,
    daysUntilExpiry,
  };
}

export function summarizeAffiliateOfferAlerts(
  offers: ManagedOffer[],
  overview: AutopilotOverviewResponse | null,
  nowMs: number = Date.now()
): AffiliateOfferAlertSummary {
  const inactiveOffers = offers.filter((o) => o.status !== 'Active');
  const activeOffers = offers.length - inactiveOffers.length;
  const pendingApprovalOffers = offers.filter(
    (o) => o.approvalStatus === 'Pending' || o.approvalStatus === 'In Review'
  );

  const pausedOfferIds = overview?.pausedOfferIds || [];
  const draftsWithOffers = (overview?.drafts || []).filter(
    (d) => Boolean(d.offerMeta) && d.status !== 'Rejected'
  );

  const expiredOrPausedDrafts: OfferExpiryAlertItem[] = [];
  const expiringSoonDrafts: OfferExpiryAlertItem[] = [];

  for (const draft of draftsWithOffers) {
    const status = getOfferExpiryStatus(draft, pausedOfferIds, nowMs);
    if (status.isExpired || status.isPaused) {
      expiredOrPausedDrafts.push({
        draft,
        reason: status.isExpired ? 'expired' : 'paused',
        expiresAt: draft.offerMeta?.offerExpiresAt ?? null,
        daysUntilExpiry: status.daysUntilExpiry,
      });
    } else if (status.isExpiringSoon) {
      expiringSoonDrafts.push({
        draft,
        reason: 'expiring-soon',
        expiresAt: draft.offerMeta?.offerExpiresAt ?? null,
        daysUntilExpiry: status.daysUntilExpiry,
      });
    }
  }

  return {
    totalOffers: offers.length,
    activeOffers,
    inactiveOffers,
    pendingApprovalOffers,
    expiredOrPausedDrafts,
    expiringSoonDrafts,
    totalAttentionCount:
      inactiveOffers.length + expiredOrPausedDrafts.length + expiringSoonDrafts.length,
  };
}

export function summarizeQualityAndValidation(
  overview: AutopilotOverviewResponse | null
): QualityAndValidationSummary {
  if (!overview) {
    return {
      totalDrafts: 0,
      averageScore: null,
      passingDraftsCount: 0,
      failingDrafts: [],
      warningDrafts: [],
      failedResearchItems: [],
      errorSources: [],
      totalAlertCount: 0,
    };
  }

  const minScore = overview.settings.minQualityScore || 85;
  const drafts = overview.drafts || [];

  const failingDrafts = drafts.filter(
    (d) =>
      d.status !== 'Rejected' &&
      (!d.qualityCheck.passed ||
        d.qualityCheck.blockingIssues.length > 0 ||
        d.qualityCheck.overallScore < minScore)
  );

  const warningDrafts = drafts.filter(
    (d) =>
      d.status !== 'Rejected' &&
      d.qualityCheck.passed &&
      d.qualityCheck.blockingIssues.length === 0 &&
      d.qualityCheck.warnings.length > 0
  );

  const passingDraftsCount = drafts.filter(
    (d) =>
      d.qualityCheck.passed &&
      d.qualityCheck.blockingIssues.length === 0 &&
      d.qualityCheck.overallScore >= minScore
  ).length;

  const averageScore =
    drafts.length > 0
      ? Math.round(
          drafts.reduce((sum, d) => sum + (d.qualityCheck.overallScore || 0), 0) / drafts.length
        )
      : null;

  const failedResearchItems = (overview.researchQueue || []).filter(
    (r) => r.status === 'failed'
  );
  const errorSources = (overview.sources || []).filter((s) => s.lastStatus === 'error');

  return {
    totalDrafts: drafts.length,
    averageScore,
    passingDraftsCount,
    failingDrafts,
    warningDrafts,
    failedResearchItems,
    errorSources,
    totalAlertCount:
      failingDrafts.length + failedResearchItems.length + errorSources.length,
  };
}

export function formatShortDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Not scheduled';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
