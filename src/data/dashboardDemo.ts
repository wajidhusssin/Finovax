import {
  AutomationRule,
  CalendarTask,
  DemoConversionRow,
  DemoTrafficPoint,
  ManagedOffer,
  SocialCampaign,
} from '../types/dashboard';

export const DEFAULT_MANAGED_OFFERS: ManagedOffer[] = [];

export const DEMO_OVERVIEW_METRICS = {
  totalAffiliateClicks: 0,
  approvedConversions: 0,
  pendingCommissionsLabel: '$0.00',
  paidCommissionsLabel: '$0.00',
};

export const DEMO_WEEKLY_PERFORMANCE: DemoTrafficPoint[] = [];

export const DEFAULT_MANAGED_NETWORKS: import('../types/dashboard').ManagedAffiliateNetwork[] = [];

export const DEMO_NETWORKS: any[] = [];

export const DEMO_CONVERSIONS: DemoConversionRow[] = [];

export const DEFAULT_CALENDAR_TASKS: CalendarTask[] = [];

export const DEFAULT_SOCIAL_CAMPAIGNS: SocialCampaign[] = [];

export const DEFAULT_AUTOMATION_RULES: AutomationRule[] = [
  {
    id: 'auto-1',
    name: 'Offer URL & HTTPS Validation Check',
    description: 'Scans local managed offers for missing or non-HTTPS destination URLs. (Active local utility)',
    enabled: true,
    lastRunLabel: 'Active (Local Check)',
  },
  {
    id: 'auto-2',
    name: 'Inactive Offer Audit Flag',
    description: 'Highlights offers marked Inactive or Pending approval so comparison pages stay accurate. (Active local utility)',
    enabled: true,
    lastRunLabel: 'Active (Local Check)',
  },
  {
    id: 'auto-3',
    name: 'Affiliate Network Postback Sync',
    description: 'Scheduled external network webhook ingestion. Requires external API connection and dedicated backend worker.',
    enabled: false,
    lastRunLabel: 'Requires Backend Worker & API Integration',
  },
  {
    id: 'auto-4',
    name: 'Automated Commission Reconciliation',
    description: 'Cross-references network conversion postbacks with approved bank deposits. Requires financial API integration.',
    enabled: false,
    lastRunLabel: 'Not Yet Implemented',
  },
];
