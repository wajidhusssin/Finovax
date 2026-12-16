import { ProductCategorySlug } from './index';

export type DashboardSectionId =
  | 'overview'
  | 'ai-article-autopilot'
  | 'affiliate-networks'
  | 'manage-offers'
  | 'ai-content-studio'
  | 'content-manager'
  | 'marketing-calendar'
  | 'social-campaigns'
  | 'link-tracking'
  | 'conversion-tracking'
  | 'commission-reports'
  | 'automation-center'
  | 'settings';

export interface DemoOwnerSession {
  uid?: string;
  email: string;
  displayName: string;
  role: 'Owner (Demo Mode)' | 'Owner (Firebase Auth)';
  authMode: 'demo-local' | 'firebase';
  emailVerified?: boolean;
  signedInAt: string;
}

export type OwnerSession = DemoOwnerSession;

export type CommissionType = 'CPA' | 'CPL' | 'RevShare' | 'Flat Fee' | 'Sample / TBD';
export type ApprovalStatus = 'Approved' | 'Pending' | 'In Review' | 'Rejected' | 'Sample';
export type OfferStatus = 'Active' | 'Inactive';

export interface ManagedOffer {
  id: string;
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
  isDemoSeed: boolean;
  updatedAt: string;
  expiresAt?: string | null;
}

export type NetworkApplicationStatus =
  | 'Researching'
  | 'Applied'
  | 'Approved'
  | 'Rejected'
  | 'Inactive';

export type NetworkTrackingMethod =
  | 'Affiliate Link / SubID Parameter'
  | 'Server-to-Server Postback (Planned)'
  | 'Redirect / Referral URL Tracking'
  | 'Manual Network Portal Reporting'
  | 'Not Configured Yet';

export interface ManagedAffiliateNetwork {
  id: string;
  ownerId?: string;
  name: string;
  officialWebsite: string;
  dashboardUrl: string;
  supportedCategories: ProductCategorySlug[];
  country: string;
  applicationStatus: NetworkApplicationStatus;
  trackingMethod: NetworkTrackingMethod;
  notes: string;
  isDemoSeed: boolean;
  updatedAt: string;
}

export interface ManagedArticleItem {
  id: string;
  title: string;
  categoryLabel: string;
  status: 'Published' | 'Draft';
  source: 'public-site' | 'local-draft';
  updatedAt: string;
  summary: string;
  bodyMarkdown?: string;
}

export interface CalendarTask {
  id: string;
  date: string;
  title: string;
  channel: 'Blog' | 'Comparison Page' | 'Newsletter' | 'Social';
  status: 'Planned' | 'Ready' | 'Completed';
}

export interface SocialCampaign {
  id: string;
  platform: 'LinkedIn' | 'X / Twitter' | 'YouTube Shorts' | 'Facebook' | 'Newsletter';
  title: string;
  targetCategory: string;
  status: 'Draft' | 'Queued' | 'Paused' | 'Completed' | 'Queued (Local)';
  scheduledDate: string;
}

export interface AutomationRule {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  lastRunLabel: string;
}

export interface DemoConversionRow {
  id: string;
  date: string;
  offerName: string;
  category: string;
  status: 'Approved' | 'Pending' | 'Declined';
  sampleCommission: string;
}

export interface DemoTrafficPoint {
  label: string;
  clicks: number;
  conversions: number;
  sampleCommissionValue: number;
}
