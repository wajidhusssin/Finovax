import {
  DEFAULT_AUTOMATION_RULES,
  DEFAULT_CALENDAR_TASKS,
  DEFAULT_MANAGED_NETWORKS,
  DEFAULT_MANAGED_OFFERS,
  DEFAULT_SOCIAL_CAMPAIGNS,
} from '../data/dashboardDemo';
import {
  AutomationRule,
  CalendarTask,
  ManagedAffiliateNetwork,
  ManagedArticleItem,
  ManagedOffer,
  SocialCampaign,
} from '../types/dashboard';

const KEYS = {
  offers: 'aia_owner_managed_offers_v1',
  networks: 'aia_owner_managed_networks_v1',
  drafts: 'aia_owner_article_drafts_v1',
  calendar: 'aia_owner_calendar_tasks_v1',
  social: 'aia_owner_social_campaigns_v1',
  automation: 'aia_owner_automation_rules_v1',
};

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in restricted browser contexts
  }
}

export function sanitizeExternalUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function loadManagedOffers(): ManagedOffer[] {
  const loaded = readJson<ManagedOffer[]>(KEYS.offers, DEFAULT_MANAGED_OFFERS);
  return loaded.map((item) => ({
    ...item,
    productName: item.productName || `${item.providerName} Product (Sample)`,
  }));
}

export function saveManagedOffers(offers: ManagedOffer[]): void {
  writeJson(KEYS.offers, offers);
}

export function resetManagedOffers(): ManagedOffer[] {
  saveManagedOffers(DEFAULT_MANAGED_OFFERS);
  return DEFAULT_MANAGED_OFFERS;
}

export function loadManagedNetworks(): ManagedAffiliateNetwork[] {
  return readJson<ManagedAffiliateNetwork[]>(KEYS.networks, DEFAULT_MANAGED_NETWORKS);
}

export function saveManagedNetworks(networks: ManagedAffiliateNetwork[]): void {
  writeJson(KEYS.networks, networks);
}

export function resetManagedNetworks(): ManagedAffiliateNetwork[] {
  saveManagedNetworks(DEFAULT_MANAGED_NETWORKS);
  return DEFAULT_MANAGED_NETWORKS;
}

export function loadLocalArticleDrafts(): ManagedArticleItem[] {
  return readJson<ManagedArticleItem[]>(KEYS.drafts, []);
}

export function saveLocalArticleDrafts(drafts: ManagedArticleItem[]): void {
  writeJson(KEYS.drafts, drafts);
}

export function loadCalendarTasks(): CalendarTask[] {
  return readJson<CalendarTask[]>(KEYS.calendar, DEFAULT_CALENDAR_TASKS);
}

export function saveCalendarTasks(tasks: CalendarTask[]): void {
  writeJson(KEYS.calendar, tasks);
}

export function loadSocialCampaigns(): SocialCampaign[] {
  return readJson<SocialCampaign[]>(KEYS.social, DEFAULT_SOCIAL_CAMPAIGNS);
}

export function saveSocialCampaigns(campaigns: SocialCampaign[]): void {
  writeJson(KEYS.social, campaigns);
}

export function loadAutomationRules(): AutomationRule[] {
  return readJson<AutomationRule[]>(KEYS.automation, DEFAULT_AUTOMATION_RULES);
}

export function saveAutomationRules(rules: AutomationRule[]): void {
  writeJson(KEYS.automation, rules);
}

export function resetAllLocalDashboardData(): void {
  if (typeof window === 'undefined') return;
  Object.values(KEYS).forEach((key) => window.localStorage.removeItem(key));
}
