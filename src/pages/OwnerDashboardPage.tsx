import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bot,
  Briefcase,
  Calendar,
  ExternalLink,
  FileText,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  Network,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import {
  AffiliateClickDoc,
  ArticleDoc,
  ArticleDraftMutationInput,
  CalendarTaskMutationInput,
  CampaignDoc,
  CampaignMutationInput,
  CommissionDoc,
  ConversionDoc,
  DatabaseOperationResult,
  NetworkMutationInput,
  OfferMutationInput,
} from '../services/database/collections';
import {
  getDatabaseRuntimeStatus,
  getNetworkRepository,
  getOfferRepository,
  getWorkspaceRepositories,
} from '../services/database/databaseService';
import {
  formatFirestoreUserError,
  testFirestoreConnection,
} from '../services/firebase/firebaseClient';
import {
  loadAutomationRules,
  loadCalendarTasks,
  loadLocalArticleDrafts,
  loadManagedNetworks,
  loadManagedOffers,
  loadSocialCampaigns,
  resetAllLocalDashboardData,
  saveAutomationRules,
  saveCalendarTasks,
  saveSocialCampaigns,
} from '../services/storageService';
import { PRODUCT_CATEGORIES } from '../data/categories';
import { BlogArticle, PageSlug } from '../types';
import {
  AutomationRule,
  CalendarTask,
  DashboardSectionId,
  DemoOwnerSession,
  ManagedAffiliateNetwork,
  ManagedArticleItem,
  ManagedOffer,
  NetworkApplicationStatus,
  SocialCampaign,
} from '../types/dashboard';
import { AffiliateNetworksSection } from '../components/dashboard/AffiliateNetworksSection';
import { AIArticleAutopilotSection } from '../components/dashboard/AIArticleAutopilotSection';
import { FinovaXLogo } from '../components/FinovaXLogo';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import {
  AIContentStudioSection,
  ContentManagerSection,
  MarketingCalendarSection,
  SocialCampaignsSection,
} from '../components/dashboard/ContentAndPlanningSections';
import {
  AutopilotArticleDraft,
  AutopilotOverviewResponse,
  fetchArchivedBaselineArticles,
  fetchAutopilotOverview,
  fetchAdminSessions,
  logoutCurrentAdminSession,
  pollCurrentAdminSessionStatus,
  revokeAdminSessionById,
  revokeAllOtherAdminSessions,
  subscribeToRemoteSessionTermination,
  fetchPublicPublishedAutopilotArticles,
  runAutopilotCycleRequest,
  syncOfferStatesWithAutopilot,
  updateAdminSecuritySettings,
  updateAutopilotSettings,
  type PublicAdminSessionView,
  type AdminSecurityEvent,
} from '../services/autopilotService';
import { AutopilotSubTab } from '../utils/dashboardAutopilotAlerts';
import { DashboardOverview } from '../components/dashboard/DashboardOverview';
import { FirestoreHealthPanel } from '../components/dashboard/FirestoreHealthPanel';
import { InactivityWarningModal } from '../components/dashboard/InactivityWarningModal';
import { ManageOffersSection } from '../components/dashboard/ManageOffersSection';
import {
  AutomationCenterSection,
  CommissionReportsSection,
  ConversionTrackingSection,
  LinkTrackingSection,
  OwnerSettingsSection,
} from '../components/dashboard/TrackingAndSystemSections';
import { AdminLogoutReason, useAdminInactivityLogout } from '../hooks/useAdminInactivityLogout';
import {
  AdminAutoLogoutSettings,
  DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS,
  sanitizeAdminAutoLogoutSettings,
  validateAdminAutoLogoutInput,
} from '../utils/adminSecuritySettings';
import { ThemeMode } from '../utils/theme';

interface OwnerDashboardPageProps {
  session: DemoOwnerSession;
  onSignOut: (reason?: AdminLogoutReason) => void;
  onNavigatePublic: (page: PageSlug) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

const SIDEBAR_ITEMS: {
  id: DashboardSectionId;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'overview', label: 'Dashboard Overview', icon: LayoutDashboard },
  { id: 'ai-article-autopilot', label: 'AI Article Autopilot', icon: Bot },
  { id: 'affiliate-networks', label: 'Affiliate Networks', icon: Network },
  { id: 'manage-offers', label: 'Manage Affiliate Offers', icon: Briefcase },
  { id: 'ai-content-studio', label: 'Content Studio', icon: Sparkles },
  { id: 'content-manager', label: 'Blog Manager', icon: FileText },
  { id: 'marketing-calendar', label: 'Marketing Calendar', icon: Calendar },
  { id: 'social-campaigns', label: 'Campaigns', icon: Share2 },
  { id: 'link-tracking', label: 'Click Tracking', icon: Link2 },
  { id: 'conversion-tracking', label: 'Conversion Tracking', icon: Target },
  { id: 'commission-reports', label: 'Commission Reports', icon: BarChart3 },
  { id: 'automation-center', label: 'Automation Center', icon: Bot },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function OwnerDashboardPage({
  session,
  onSignOut,
  onNavigatePublic,
  theme,
  onToggleTheme,
}: OwnerDashboardPageProps) {
  const [activeSection, setActiveSection] = useState<DashboardSectionId>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const dbStatus = useMemo(() => getDatabaseRuntimeStatus(session.authMode), [session.authMode]);
  const offerRepository = useMemo(() => getOfferRepository(session.authMode), [session.authMode]);
  const networkRepository = useMemo(
    () => getNetworkRepository(session.authMode),
    [session.authMode]
  );
  const workspaceRepositories = useMemo(
    () => getWorkspaceRepositories(session.authMode),
    [session.authMode]
  );

  const [offers, setOffers] = useState<ManagedOffer[]>(() =>
    session.authMode === 'demo-local' ? loadManagedOffers() : []
  );
  const [isLoadingOffers, setIsLoadingOffers] = useState(false);
  const [offerDbError, setOfferDbError] = useState<string | null>(null);

  const [networks, setNetworks] = useState<ManagedAffiliateNetwork[]>(() =>
    session.authMode === 'demo-local' ? loadManagedNetworks() : []
  );
  const [isLoadingNetworks, setIsLoadingNetworks] = useState(false);
  const [networkDbError, setNetworkDbError] = useState<string | null>(null);

  const [localDrafts, setLocalDrafts] = useState<ManagedArticleItem[]>(() =>
    session.authMode === 'demo-local' ? loadLocalArticleDrafts() : []
  );
  const [isLoadingArticles, setIsLoadingArticles] = useState(false);
  const [articleDbError, setArticleDbError] = useState<string | null>(null);

  const [calendarTasks, setCalendarTasks] = useState<CalendarTask[]>(() =>
    loadCalendarTasks()
  );
  const [cloudCalendarTaskIds, setCloudCalendarTaskIds] = useState<Set<string>>(
    () => new Set()
  );
  const [isLoadingCalendarTasks, setIsLoadingCalendarTasks] = useState(false);
  const [calendarDbError, setCalendarDbError] = useState<string | null>(null);
  const [socialCampaigns, setSocialCampaigns] = useState<SocialCampaign[]>(() =>
    loadSocialCampaigns()
  );
  const [cloudCampaignIds, setCloudCampaignIds] = useState<Set<string>>(() => new Set());
  const [isLoadingCampaigns, setIsLoadingCampaigns] = useState(false);
  const [campaignDbError, setCampaignDbError] = useState<string | null>(null);
  const [affiliateClicks, setAffiliateClicks] = useState<AffiliateClickDoc[]>([]);
  const [isLoadingClicks, setIsLoadingClicks] = useState(false);
  const [clicksDbError, setClicksDbError] = useState<string | null>(null);
  const [conversions, setConversions] = useState<ConversionDoc[]>([]);
  const [isLoadingConversions, setIsLoadingConversions] = useState(false);
  const [conversionsDbError, setConversionsDbError] = useState<string | null>(null);
  const [commissions, setCommissions] = useState<CommissionDoc[]>([]);
  const [isLoadingCommissions, setIsLoadingCommissions] = useState(false);
  const [commissionsDbError, setCommissionsDbError] = useState<string | null>(null);
  const [automationRules, setAutomationRules] = useState<AutomationRule[]>(() =>
    loadAutomationRules()
  );
  const [archivedBaselineArticles, setArchivedBaselineArticles] = useState<BlogArticle[]>([]);
  const [freshPublicArticleCount, setFreshPublicArticleCount] = useState(0);
  const [preselectedOfferForBuilder, setPreselectedOfferForBuilder] = useState<ManagedOffer | null>(
    null
  );

  const [autopilotOverview, setAutopilotOverview] = useState<AutopilotOverviewResponse | null>(null);
  const [isLoadingAutopilot, setIsLoadingAutopilot] = useState(true);
  const [autopilotError, setAutopilotError] = useState<string | null>(null);
  const [autopilotNotice, setAutopilotNotice] = useState<string | null>(null);
  const [isRunningAutopilotCycle, setIsRunningAutopilotCycle] = useState(false);
  const [autopilotSettingsSaving, setAutopilotSettingsSaving] = useState(false);
  const [requestedAutopilotTab, setRequestedAutopilotTab] = useState<AutopilotSubTab | null>(null);
  const [securitySettings, setSecuritySettings] = useState<AdminAutoLogoutSettings>(
    () => ({ ...DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS })
  );
  const [isLoadingSecuritySettings, setIsLoadingSecuritySettings] = useState(true);
  const [securitySettingsError, setSecuritySettingsError] = useState<string | null>(null);

  const [activeSessions, setActiveSessions] = useState<PublicAdminSessionView[]>([]);
  const [recentSecurityEvents, setRecentSecurityEvents] = useState<AdminSecurityEvent[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(true);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);
  const [isRevokingAllOtherSessions, setIsRevokingAllOtherSessions] = useState(false);

  const handleAutoTimeoutSignOut = useCallback(() => {
    onSignOut('inactivity');
  }, [onSignOut]);

  const handleRemoteSessionLogout = useCallback(
    (reason: AdminLogoutReason) => {
      onSignOut(reason);
    },
    [onSignOut]
  );

  const handleRemoteSecuritySettingsUpdate = useCallback(
    (next: AdminAutoLogoutSettings) => {
      setSecuritySettings(sanitizeAdminAutoLogoutSettings(next));
    },
    []
  );

  const {
    warningVisible,
    secondsRemaining,
    stayLoggedIn,
    broadcastManualLogout,
    broadcastSettingsUpdated,
  } = useAdminInactivityLogout({
    authenticated: true,
    settings: securitySettings,
    onAutoLogout: handleAutoTimeoutSignOut,
    onRemoteLogout: handleRemoteSessionLogout,
    onRemoteSettingsUpdate: handleRemoteSecuritySettingsUpdate,
  });

  const loadSessionsData = useCallback(async () => {
    setSessionsError(null);
    try {
      const res = await fetchAdminSessions();
      if (res.ok) {
        setActiveSessions(res.sessions || []);
        setRecentSecurityEvents(res.recentSecurityEvents || []);
      }
    } catch (err) {
      setSessionsError(
        err instanceof Error ? err.message : 'Unable to load active admin sessions.'
      );
    } finally {
      setIsLoadingSessions(false);
    }
  }, []);

  const handleRevokeSingleSession = useCallback(
    async (sessionId: string): Promise<{ ok: boolean; error?: string }> => {
      setRevokingSessionId(sessionId);
      setSessionsError(null);
      try {
        const res = await revokeAdminSessionById(sessionId);
        if (res.ok) {
          setActiveSessions(res.sessions || []);
          setRecentSecurityEvents(res.recentSecurityEvents || []);
          return { ok: true };
        }
        return { ok: false, error: 'Failed to close session.' };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to close session.';
        setSessionsError(message);
        return { ok: false, error: message };
      } finally {
        setRevokingSessionId(null);
      }
    },
    []
  );

  const handleRevokeAllOthers = useCallback(async (): Promise<{
    ok: boolean;
    revokedCount?: number;
    error?: string;
  }> => {
    setIsRevokingAllOtherSessions(true);
    setSessionsError(null);
    try {
      const res = await revokeAllOtherAdminSessions();
      if (res.ok) {
        setActiveSessions(res.sessions || []);
        setRecentSecurityEvents(res.recentSecurityEvents || []);
        return { ok: true, revokedCount: res.revokedCount };
      }
      return { ok: false, error: 'Failed to sign out other sessions.' };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to sign out other sessions.';
      setSessionsError(message);
      return { ok: false, error: message };
    } finally {
      setIsRevokingAllOtherSessions(false);
    }
  }, []);

  // Register session on dashboard mount & subscribe to remote termination listener
  useEffect(() => {
    let cancelled = false;
    void loadSessionsData();

    const unsubscribeRemote = subscribeToRemoteSessionTermination((code) => {
      if (cancelled) return;
      onSignOut(code === 'SESSION_REVOKED' ? 'remote-revoked' : 'session-expired');
    });

    // Periodic heartbeat poll every 45s to validate session status and refresh lists
    const intervalId = window.setInterval(() => {
      if (cancelled) return;
      void pollCurrentAdminSessionStatus()
        .then((current) => {
          if (!current || current.status !== 'active') {
            onSignOut('remote-revoked');
          } else {
            void loadSessionsData();
          }
        })
        .catch(() => {});
    }, 45_000);

    return () => {
      cancelled = true;
      unsubscribeRemote();
      window.clearInterval(intervalId);
    };
  }, [loadSessionsData, onSignOut]);

  const handleManualSignOut = useCallback(() => {
    broadcastManualLogout();
    void logoutCurrentAdminSession('manual-logout');
    onSignOut('manual');
  }, [broadcastManualLogout, onSignOut]);

  const handleSaveSecuritySettings = useCallback(
    async (
      next: AdminAutoLogoutSettings
    ): Promise<{ ok: boolean; settings?: AdminAutoLogoutSettings; error?: string }> => {
      const validation = validateAdminAutoLogoutInput(next);
      if (!validation.ok || !validation.settings) {
        return { ok: false, error: validation.error || 'Invalid security settings.' };
      }

      setSecuritySettingsError(null);
      try {
        const res = await updateAdminSecuritySettings(validation.settings);
        const applied = sanitizeAdminAutoLogoutSettings(res.securitySettings);
        setSecuritySettings(applied);
        broadcastSettingsUpdated(applied);
        return { ok: true, settings: applied };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to save security settings.';
        setSecuritySettingsError(message);
        return { ok: false, error: message };
      }
    },
    [broadcastSettingsUpdated]
  );

  const refreshAutopilotOverview = useCallback(async () => {
    setAutopilotError(null);
    try {
      const data = await fetchAutopilotOverview();
      setAutopilotOverview(data);
      if (data.settings?.security) {
        setSecuritySettings(sanitizeAdminAutoLogoutSettings(data.settings.security));
        setSecuritySettingsError(null);
      }
      if (typeof data.metrics?.freshPublicCount === 'number') {
        setFreshPublicArticleCount(data.metrics.freshPublicCount);
      }
    } catch (err) {
      setAutopilotError(
        err instanceof Error ? err.message : 'Unable to load AI Article Autopilot overview.'
      );
      setSecuritySettingsError(
        'Could not fetch persisted security settings from the server.'
      );
    } finally {
      setIsLoadingAutopilot(false);
      setIsLoadingSecuritySettings(false);
    }
  }, []);

  const handleRunAutopilotCycle = useCallback(
    async (discoverOnly: boolean) => {
      setIsRunningAutopilotCycle(true);
      setAutopilotError(null);
      setAutopilotNotice(null);
      try {
        const res = await runAutopilotCycleRequest({ discoverOnly });
        await refreshAutopilotOverview();
        if (!res.ok || res.log.status === 'failed') {
          setAutopilotError(res.log.errors[0] || res.log.message);
        } else if (res.log.errors.length > 0) {
          setAutopilotNotice(`${res.log.message} (${res.log.errors[0]})`);
        } else {
          setAutopilotNotice(res.log.message);
        }
      } catch (err) {
        setAutopilotError(err instanceof Error ? err.message : 'Automation run failed.');
      } finally {
        setIsRunningAutopilotCycle(false);
      }
    },
    [refreshAutopilotOverview]
  );

  const handleToggleAutopilotAutomation = useCallback(async () => {
    if (!autopilotOverview) return;
    setAutopilotSettingsSaving(true);
    setAutopilotError(null);
    setAutopilotNotice(null);
    const nextEnabled = !autopilotOverview.settings.automationEnabled;
    try {
      await updateAutopilotSettings({ automationEnabled: nextEnabled });
      await refreshAutopilotOverview();
      setAutopilotNotice(
        nextEnabled
          ? 'Background AI Autopilot scheduler resumed (Mon/Wed/Fri 9:00 AM ET).'
          : 'Background AI Autopilot scheduler paused.'
      );
    } catch (err) {
      setAutopilotError(
        err instanceof Error ? err.message : 'Unable to update Autopilot scheduler state.'
      );
    } finally {
      setAutopilotSettingsSaving(false);
    }
  }, [autopilotOverview, refreshAutopilotOverview]);

  const navigateToAutopilotTab = useCallback((tab: AutopilotSubTab) => {
    setRequestedAutopilotTab(tab);
    setActiveSection('ai-article-autopilot');
  }, []);

  const refreshOffers = useCallback(async () => {
    setIsLoadingOffers(true);
    setOfferDbError(null);
    try {
      const res = await offerRepository.listOffers(session.uid);
      if (res.ok && res.data) {
        setOffers(res.data);
      } else if (!res.ok) {
        setOfferDbError(res.error || 'Failed to load affiliate offers.');
      }
    } catch (error) {
      setOfferDbError(formatFirestoreUserError(error));
    } finally {
      setIsLoadingOffers(false);
    }
  }, [offerRepository, session.uid]);

  const refreshNetworks = useCallback(async () => {
    setIsLoadingNetworks(true);
    setNetworkDbError(null);
    try {
      const res = await networkRepository.listNetworks(session.uid);
      if (res.ok && res.data) {
        setNetworks(res.data);
      } else if (!res.ok) {
        setNetworkDbError(res.error || 'Failed to load affiliate networks.');
      }
    } catch (error) {
      setNetworkDbError(formatFirestoreUserError(error));
    } finally {
      setIsLoadingNetworks(false);
    }
  }, [networkRepository, session.uid]);

  const mapArticleDocToItem = useCallback(
    (doc: ArticleDoc): ManagedArticleItem => ({
      id: doc.id,
      title: doc.title,
      categoryLabel: doc.categoryLabel,
      status: doc.status,
      source: 'local-draft',
      updatedAt: doc.updatedAt,
      summary: doc.summary,
      bodyMarkdown: doc.bodyMarkdown,
    }),
    []
  );

  const refreshArticles = useCallback(async () => {
    setIsLoadingArticles(true);
    setArticleDbError(null);
    try {
      const res = await workspaceRepositories.listArticles(session.uid);
      if (res.ok && res.data) {
        setLocalDrafts(res.data.map(mapArticleDocToItem));
      } else if (!res.ok) {
        setArticleDbError(res.error || 'Failed to load saved article drafts.');
      }
    } catch (error) {
      setArticleDbError(formatFirestoreUserError(error));
    } finally {
      setIsLoadingArticles(false);
    }
  }, [workspaceRepositories, session.uid, mapArticleDocToItem]);

  const refreshCalendarTasks = useCallback(async () => {
    setIsLoadingCalendarTasks(true);
    setCalendarDbError(null);
    try {
      const res = await workspaceRepositories.listCalendarTasks(session.uid);
      if (res.ok && res.data) {
        if (dbStatus.canPersistToCloud) {
          const cloudTasks = res.data;
          const cloudIds = new Set(cloudTasks.map((t) => t.id));
          setCloudCalendarTaskIds(cloudIds);
          const existingLocal = loadCalendarTasks().filter((t) => !cloudIds.has(t.id));
          setCalendarTasks([...cloudTasks, ...existingLocal]);
        } else {
          setCloudCalendarTaskIds(new Set());
          setCalendarTasks(res.data);
        }
      } else if (!res.ok) {
        setCalendarDbError(res.error || 'Failed to load marketing calendar tasks.');
      }
    } catch (error) {
      setCalendarDbError(formatFirestoreUserError(error));
    } finally {
      setIsLoadingCalendarTasks(false);
    }
  }, [workspaceRepositories, session.uid, dbStatus.canPersistToCloud]);

  const mapCampaignDocToSocial = useCallback(
    (doc: CampaignDoc): SocialCampaign => ({
      id: doc.id,
      platform: doc.platform,
      title: doc.title,
      targetCategory: doc.targetCategory,
      status: doc.status,
      scheduledDate: doc.scheduledDate,
    }),
    []
  );

  const refreshSocialCampaigns = useCallback(async () => {
    setIsLoadingCampaigns(true);
    setCampaignDbError(null);
    try {
      const res = await workspaceRepositories.listCampaigns(session.uid);
      if (res.ok && res.data) {
        const cloudItems = res.data.map(mapCampaignDocToSocial);
        if (dbStatus.canPersistToCloud) {
          const cloudIds = new Set(cloudItems.map((c) => c.id));
          setCloudCampaignIds(cloudIds);
          const existingLocal = loadSocialCampaigns().filter((c) => !cloudIds.has(c.id));
          setSocialCampaigns([...cloudItems, ...existingLocal]);
        } else {
          setCloudCampaignIds(new Set());
          setSocialCampaigns(cloudItems);
        }
      } else if (!res.ok) {
        setCampaignDbError(res.error || 'Failed to load social campaigns.');
      }
    } catch (error) {
      setCampaignDbError(formatFirestoreUserError(error));
    } finally {
      setIsLoadingCampaigns(false);
    }
  }, [workspaceRepositories, session.uid, dbStatus.canPersistToCloud, mapCampaignDocToSocial]);

  const refreshAffiliateClicks = useCallback(async () => {
    setIsLoadingClicks(true);
    setClicksDbError(null);
    try {
      const res = await workspaceRepositories.listAffiliateClicks(session.uid);
      if (res.ok && res.data) {
        setAffiliateClicks(res.data);
      } else if (!res.ok) {
        setClicksDbError(res.error || 'Failed to load affiliate click records.');
      }
    } catch (error) {
      setClicksDbError(formatFirestoreUserError(error));
    } finally {
      setIsLoadingClicks(false);
    }
  }, [workspaceRepositories, session.uid]);

  const handleRefreshClickTracking = useCallback(async () => {
    await Promise.all([refreshOffers(), refreshAffiliateClicks()]);
  }, [refreshOffers, refreshAffiliateClicks]);

  const refreshConversions = useCallback(async () => {
    setIsLoadingConversions(true);
    setConversionsDbError(null);
    try {
      const res = await workspaceRepositories.listConversions(session.uid);
      if (res.ok && res.data) {
        setConversions(res.data);
      } else if (!res.ok) {
        setConversionsDbError(res.error || 'Failed to load conversion records.');
      }
    } catch (error) {
      setConversionsDbError(formatFirestoreUserError(error));
    } finally {
      setIsLoadingConversions(false);
    }
  }, [workspaceRepositories, session.uid]);

  const refreshCommissions = useCallback(async () => {
    setIsLoadingCommissions(true);
    setCommissionsDbError(null);
    try {
      const res = await workspaceRepositories.listCommissions(session.uid);
      if (res.ok && res.data) {
        setCommissions(res.data);
      } else if (!res.ok) {
        setCommissionsDbError(res.error || 'Failed to load commission records.');
      }
    } catch (error) {
      setCommissionsDbError(formatFirestoreUserError(error));
    } finally {
      setIsLoadingCommissions(false);
    }
  }, [workspaceRepositories, session.uid]);

  const handleRefreshConversionTracking = useCallback(async () => {
    await Promise.all([refreshConversions(), refreshCommissions(), refreshAffiliateClicks()]);
  }, [refreshConversions, refreshCommissions, refreshAffiliateClicks]);

  useEffect(() => {
    void refreshOffers();
    void refreshNetworks();
    void refreshArticles();
    void refreshCalendarTasks();
    void refreshSocialCampaigns();
    void refreshAffiliateClicks();
    void refreshConversions();
    void refreshCommissions();
    void refreshAutopilotOverview();
    void fetchArchivedBaselineArticles()
      .then((items) => setArchivedBaselineArticles(items))
      .catch(() => {});
    void fetchPublicPublishedAutopilotArticles()
      .then((items) => setFreshPublicArticleCount(items.length))
      .catch(() => {});
    if (dbStatus.canPersistToCloud) {
      void testFirestoreConnection();
    }
  }, [
    refreshOffers,
    refreshNetworks,
    refreshArticles,
    refreshCalendarTasks,
    refreshSocialCampaigns,
    refreshAffiliateClicks,
    refreshConversions,
    refreshCommissions,
    refreshAutopilotOverview,
    dbStatus.canPersistToCloud,
  ]);

  const handleCreateOffer = async (input: OfferMutationInput) => {
    setOfferDbError(null);
    try {
      const res = await offerRepository.createOffer(input, session.uid);
      if (res.ok && res.data) {
        const nextOffers = [res.data!, ...offers];
        setOffers(nextOffers);
        void syncOfferStatesWithAutopilot(nextOffers)
          .then(() => refreshAutopilotOverview())
          .catch(() => {});
      } else if (!res.ok) {
        setOfferDbError(res.error || 'Unable to create offer.');
      }
      return res;
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setOfferDbError(message);
      return { ok: false, error: message, storageMode: offerRepository.mode };
    }
  };

  const handleUpdateOffer = async (id: string, input: OfferMutationInput) => {
    setOfferDbError(null);
    try {
      const res = await offerRepository.updateOffer(id, input, session.uid);
      if (res.ok && res.data) {
        const nextOffers = offers.map((item) => (item.id === id ? res.data! : item));
        setOffers(nextOffers);
        void syncOfferStatesWithAutopilot(nextOffers)
          .then(() => refreshAutopilotOverview())
          .catch(() => {});
      } else if (!res.ok) {
        setOfferDbError(res.error || 'Unable to update offer.');
      }
      return res;
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setOfferDbError(message);
      return { ok: false, error: message, storageMode: offerRepository.mode };
    }
  };

  const handleToggleOfferStatus = async (offer: ManagedOffer) => {
    setOfferDbError(null);
    try {
      const res = await offerRepository.toggleOfferStatus(offer, session.uid);
      if (res.ok && res.data) {
        const nextOffers = offers.map((item) => (item.id === offer.id ? res.data! : item));
        setOffers(nextOffers);
        void syncOfferStatesWithAutopilot(nextOffers)
          .then(() => refreshAutopilotOverview())
          .catch(() => {});
      } else if (!res.ok) {
        setOfferDbError(res.error || 'Unable to toggle offer status.');
      }
      return res;
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setOfferDbError(message);
      return { ok: false, error: message, storageMode: offerRepository.mode };
    }
  };

  const handleDeleteOffer = async (id: string) => {
    setOfferDbError(null);
    try {
      const res = await offerRepository.deleteOffer(id, session.uid);
      if (res.ok) {
        const nextOffers = offers.filter((item) => item.id !== id);
        setOffers(nextOffers);
        void syncOfferStatesWithAutopilot(nextOffers)
          .then(() => refreshAutopilotOverview())
          .catch(() => {});
      } else {
        setOfferDbError(res.error || 'Unable to delete offer.');
      }
      return res;
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setOfferDbError(message);
      return { ok: false, error: message, storageMode: offerRepository.mode };
    }
  };

  const handleResetOffers = async () => {
    const res = await offerRepository.resetDemoSeed();
    if (res.ok && res.data) {
      setOffers(res.data);
      void syncOfferStatesWithAutopilot(res.data)
        .then(() => refreshAutopilotOverview())
        .catch(() => {});
    }
    return res;
  };

  const handleCreateNetwork = async (input: NetworkMutationInput) => {
    setNetworkDbError(null);
    try {
      const res = await networkRepository.createNetwork(input, session.uid);
      if (res.ok && res.data) {
        setNetworks((prev) => [res.data!, ...prev]);
      } else if (!res.ok) {
        setNetworkDbError(res.error || 'Unable to save affiliate network.');
      }
      return res;
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setNetworkDbError(message);
      return { ok: false, error: message, storageMode: networkRepository.mode };
    }
  };

  const handleUpdateNetwork = async (id: string, input: NetworkMutationInput) => {
    setNetworkDbError(null);
    try {
      const res = await networkRepository.updateNetwork(id, input, session.uid);
      if (res.ok && res.data) {
        setNetworks((prev) => prev.map((item) => (item.id === id ? res.data! : item)));
      } else if (!res.ok) {
        setNetworkDbError(res.error || 'Unable to update affiliate network.');
      }
      return res;
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setNetworkDbError(message);
      return { ok: false, error: message, storageMode: networkRepository.mode };
    }
  };

  const handleChangeNetworkStatus = async (
    network: ManagedAffiliateNetwork,
    nextStatus: NetworkApplicationStatus
  ) => {
    setNetworkDbError(null);
    try {
      const res = await networkRepository.setNetworkApplicationStatus(
        network,
        nextStatus,
        session.uid
      );
      if (res.ok && res.data) {
        setNetworks((prev) => prev.map((item) => (item.id === network.id ? res.data! : item)));
      } else if (!res.ok) {
        setNetworkDbError(res.error || 'Unable to update network status.');
      }
      return res;
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setNetworkDbError(message);
      return { ok: false, error: message, storageMode: networkRepository.mode };
    }
  };

  const handleDeleteNetwork = async (id: string) => {
    setNetworkDbError(null);
    try {
      const res = await networkRepository.deleteNetwork(id, session.uid);
      if (res.ok) {
        setNetworks((prev) => prev.filter((item) => item.id !== id));
      } else {
        setNetworkDbError(res.error || 'Unable to delete network record.');
      }
      return res;
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setNetworkDbError(message);
      return { ok: false, error: message, storageMode: networkRepository.mode };
    }
  };

  const handleResetNetworks = async () => {
    const res = await networkRepository.resetDemoSeed();
    if (res.ok && res.data) {
      setNetworks(res.data);
    }
    return res;
  };

  const validCategoryLabels = useMemo(
    () => PRODUCT_CATEGORIES.map((c) => c.title),
    []
  );

  const handleCreateArticleDraft = async (
    input: ArticleDraftMutationInput
  ): Promise<DatabaseOperationResult<ManagedArticleItem>> => {
    setArticleDbError(null);
    const mode = dbStatus.canPersistToCloud ? ('firestore' as const) : ('demo-local' as const);
    try {
      const res = await workspaceRepositories.createArticleDraft(
        input,
        session.uid,
        validCategoryLabels
      );
      if (res.ok && res.data) {
        const createdItem = mapArticleDocToItem(res.data);
        setLocalDrafts((prev) => [createdItem, ...prev]);
        return {
          ok: true,
          storageMode: res.storageMode,
          data: createdItem,
        };
      }
      const message = res.error || 'Unable to save article draft.';
      setArticleDbError(message);
      return { ok: false, error: message, storageMode: res.storageMode };
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setArticleDbError(message);
      return { ok: false, error: message, storageMode: mode };
    }
  };

  const handleUpdateArticleDraft = async (
    id: string,
    input: ArticleDraftMutationInput
  ): Promise<DatabaseOperationResult<ManagedArticleItem>> => {
    setArticleDbError(null);
    const mode = dbStatus.canPersistToCloud ? ('firestore' as const) : ('demo-local' as const);
    try {
      const res = await workspaceRepositories.updateArticleDraft(
        id,
        input,
        session.uid,
        validCategoryLabels
      );
      if (res.ok && res.data) {
        const existing = localDrafts.find((item) => item.id === id);
        const updatedItem: ManagedArticleItem = {
          ...mapArticleDocToItem(res.data),
          status: existing?.status ?? res.data.status,
        };
        setLocalDrafts((prev) =>
          prev.map((item) => (item.id === id ? updatedItem : item))
        );
        return {
          ok: true,
          storageMode: res.storageMode,
          data: updatedItem,
        };
      }
      const message = res.error || 'Unable to update article draft.';
      setArticleDbError(message);
      return { ok: false, error: message, storageMode: res.storageMode };
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setArticleDbError(message);
      return { ok: false, error: message, storageMode: mode };
    }
  };

  const handleToggleArticleStatus = async (
    draft: ManagedArticleItem
  ): Promise<DatabaseOperationResult<ManagedArticleItem>> => {
    setArticleDbError(null);
    const nextStatus = draft.status === 'Draft' ? 'Published' : 'Draft';
    const mode = dbStatus.canPersistToCloud ? ('firestore' as const) : ('demo-local' as const);
    try {
      const res = await workspaceRepositories.updateArticleStatus(
        draft.id,
        nextStatus,
        session.uid
      );
      if (!res.ok) {
        const message = res.error || 'Unable to update draft status.';
        setArticleDbError(message);
        return { ok: false, error: message, storageMode: res.storageMode };
      }
      const updated: ManagedArticleItem = {
        ...draft,
        status: nextStatus,
        updatedAt: new Date().toISOString().slice(0, 10),
      };
      setLocalDrafts((prev) => prev.map((item) => (item.id === draft.id ? updated : item)));
      return { ok: true, storageMode: res.storageMode, data: updated };
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setArticleDbError(message);
      return { ok: false, error: message, storageMode: mode };
    }
  };

  const handleDeleteArticleDraft = async (
    id: string
  ): Promise<DatabaseOperationResult<void>> => {
    setArticleDbError(null);
    const mode = dbStatus.canPersistToCloud ? ('firestore' as const) : ('demo-local' as const);
    try {
      const res = await workspaceRepositories.deleteArticle(id, session.uid);
      if (res.ok) {
        setLocalDrafts((prev) => prev.filter((item) => item.id !== id));
        return { ok: true, storageMode: res.storageMode };
      }
      const message = res.error || 'Unable to delete draft.';
      setArticleDbError(message);
      return { ok: false, error: message, storageMode: res.storageMode };
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setArticleDbError(message);
      return { ok: false, error: message, storageMode: mode };
    }
  };

  const handleSyncAutopilotDraftToBlogManager = async (
    draft: AutopilotArticleDraft,
    publishImmediately: boolean
  ): Promise<DatabaseOperationResult<ManagedArticleItem>> => {
    setArticleDbError(null);
    const mode = dbStatus.canPersistToCloud ? ('firestore' as const) : ('demo-local' as const);
    const deterministicId =
      draft.firestoreArticleId ||
      `ap_${draft.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60)}`;
    const existing = localDrafts.find((d) => d.id === deterministicId);
    const mappedCategory = validCategoryLabels.includes(draft.categoryLabel)
      ? draft.categoryLabel
      : validCategoryLabels[0] || 'Personal Loans';

    try {
      let resultDoc: ArticleDoc | undefined;
      if (existing) {
        const upRes = await workspaceRepositories.updateArticleDraft(
          deterministicId,
          {
            title: draft.title,
            categoryLabel: mappedCategory,
            summary: draft.excerpt,
            bodyMarkdown: draft.bodyMarkdown,
          },
          session.uid,
          validCategoryLabels
        );
        if (!upRes.ok || !upRes.data) {
          return {
            ok: false,
            error: upRes.error || 'Unable to update Firestore article draft.',
            storageMode: upRes.storageMode,
          };
        }
        resultDoc = upRes.data;
      } else {
        const saveRes = await workspaceRepositories.saveArticleDraft({
          id: deterministicId,
          ownerId: session.uid,
          slug: draft.slug,
          title: draft.title,
          categoryLabel: mappedCategory,
          status: 'Draft',
          summary: draft.excerpt,
          bodyMarkdown: draft.bodyMarkdown,
          isDemoSeed: false,
        });
        if (!saveRes.ok || !saveRes.data) {
          return {
            ok: false,
            error: saveRes.error || 'Unable to create Firestore article draft.',
            storageMode: saveRes.storageMode,
          };
        }
        resultDoc = saveRes.data;
      }

      if (publishImmediately && resultDoc) {
        const pubRes = await workspaceRepositories.updateArticleStatus(
          deterministicId,
          'Published',
          session.uid
        );
        if (!pubRes.ok) {
          return {
            ok: false,
            error: pubRes.error || 'Unable to update Firestore article status to Published.',
            storageMode: pubRes.storageMode,
          };
        }
        resultDoc = { ...resultDoc, status: 'Published' };
      }

      const item = mapArticleDocToItem(resultDoc);
      setLocalDrafts((prev) => {
        const exists = prev.some((d) => d.id === item.id);
        return exists ? prev.map((d) => (d.id === item.id ? item : d)) : [item, ...prev];
      });
      return { ok: true, data: item, storageMode: mode };
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setArticleDbError(message);
      return { ok: false, error: message, storageMode: mode };
    }
  };

  const handleCreateCalendarTask = async (
    input: CalendarTaskMutationInput
  ): Promise<DatabaseOperationResult<CalendarTask>> => {
    setCalendarDbError(null);
    if (!dbStatus.canPersistToCloud) {
      const message =
        'Firestore database persistence is not active. Please sign in with your verified owner Firebase account to add tasks.';
      setCalendarDbError(message);
      return { ok: false, error: message, storageMode: 'demo-local' };
    }

    try {
      const res = await workspaceRepositories.createCalendarTask(input, session.uid);
      if (res.ok && res.data) {
        await refreshCalendarTasks();
        return {
          ok: true,
          storageMode: res.storageMode,
          data: res.data,
        };
      }
      const message = res.error || 'Unable to save calendar task to Firestore.';
      setCalendarDbError(message);
      return { ok: false, error: message, storageMode: res.storageMode };
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setCalendarDbError(message);
      return { ok: false, error: message, storageMode: 'firestore' };
    }
  };

  const handleCycleCalendarTaskStatus = async (
    task: CalendarTask
  ): Promise<DatabaseOperationResult<CalendarTask>> => {
    setCalendarDbError(null);
    const order: CalendarTask['status'][] = ['Planned', 'Ready', 'Completed'];
    const nextStatus = order[(order.indexOf(task.status) + 1) % order.length];

    if (!cloudCalendarTaskIds.has(task.id)) {
      const existingLocal = loadCalendarTasks();
      const updatedLocal = existingLocal.map((item) =>
        item.id === task.id ? { ...item, status: nextStatus } : item
      );
      saveCalendarTasks(updatedLocal);
      setCalendarTasks((prev) =>
        prev.map((item) => (item.id === task.id ? { ...item, status: nextStatus } : item))
      );
      return {
        ok: true,
        storageMode: dbStatus.canPersistToCloud ? 'firestore' : 'demo-local',
        data: { ...task, status: nextStatus },
      };
    }

    try {
      const res = await workspaceRepositories.updateCalendarTaskStatus(
        task.id,
        nextStatus,
        session.uid
      );
      if (!res.ok) {
        const message = res.error || 'Unable to update task status.';
        setCalendarDbError(message);
        return { ok: false, error: message, storageMode: res.storageMode };
      }
      await refreshCalendarTasks();
      return {
        ok: true,
        storageMode: res.storageMode,
        data: { ...task, status: nextStatus },
      };
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setCalendarDbError(message);
      return {
        ok: false,
        error: message,
        storageMode: dbStatus.canPersistToCloud ? 'firestore' : 'demo-local',
      };
    }
  };

  const handleDeleteCalendarTask = async (
    task: CalendarTask
  ): Promise<DatabaseOperationResult<void>> => {
    setCalendarDbError(null);
    if (!cloudCalendarTaskIds.has(task.id)) {
      const updatedLocal = loadCalendarTasks().filter((item) => item.id !== task.id);
      saveCalendarTasks(updatedLocal);
      setCalendarTasks((prev) => prev.filter((item) => item.id !== task.id));
      return {
        ok: true,
        storageMode: dbStatus.canPersistToCloud ? 'firestore' : 'demo-local',
      };
    }

    try {
      const res = await workspaceRepositories.deleteCalendarTask(task.id, session.uid);
      if (!res.ok) {
        const message = res.error || 'Unable to delete calendar task.';
        setCalendarDbError(message);
        return { ok: false, error: message, storageMode: res.storageMode };
      }
      await refreshCalendarTasks();
      return { ok: true, storageMode: res.storageMode };
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setCalendarDbError(message);
      return {
        ok: false,
        error: message,
        storageMode: dbStatus.canPersistToCloud ? 'firestore' : 'demo-local',
      };
    }
  };

  const handleCreateCampaign = async (
    input: CampaignMutationInput
  ): Promise<DatabaseOperationResult<SocialCampaign>> => {
    setCampaignDbError(null);
    if (!dbStatus.canPersistToCloud) {
      const message =
        'Firestore database persistence is not active. Please sign in with your verified owner Firebase account to create campaigns.';
      setCampaignDbError(message);
      return { ok: false, error: message, storageMode: 'demo-local' };
    }

    try {
      const res = await workspaceRepositories.createCampaign(input, session.uid);
      if (res.ok && res.data) {
        const created = mapCampaignDocToSocial(res.data);
        await refreshSocialCampaigns();
        return {
          ok: true,
          storageMode: res.storageMode,
          data: created,
        };
      }
      const message = res.error || 'Unable to save campaign to Firestore.';
      setCampaignDbError(message);
      return { ok: false, error: message, storageMode: res.storageMode };
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setCampaignDbError(message);
      return { ok: false, error: message, storageMode: 'firestore' };
    }
  };

  const handleUpdateCampaign = async (
    id: string,
    input: CampaignMutationInput
  ): Promise<DatabaseOperationResult<SocialCampaign>> => {
    setCampaignDbError(null);
    if (!cloudCampaignIds.has(id)) {
      const updatedLocal = loadSocialCampaigns().map((item) =>
        item.id === id
          ? {
              ...item,
              platform: input.platform,
              title: input.title,
              targetCategory: input.targetCategory,
              scheduledDate: input.scheduledDate,
              status: input.status ?? item.status,
            }
          : item
      );
      saveSocialCampaigns(updatedLocal);
      const updatedItem = updatedLocal.find((item) => item.id === id);
      setSocialCampaigns((prev) =>
        prev.map((item) => (item.id === id && updatedItem ? updatedItem : item))
      );
      return {
        ok: true,
        storageMode: dbStatus.canPersistToCloud ? 'firestore' : 'demo-local',
        data: updatedItem,
      };
    }

    try {
      const res = await workspaceRepositories.updateCampaign(id, input, session.uid);
      if (res.ok && res.data) {
        const updated = mapCampaignDocToSocial(res.data);
        await refreshSocialCampaigns();
        return {
          ok: true,
          storageMode: res.storageMode,
          data: updated,
        };
      }
      const message = res.error || 'Unable to update campaign in Firestore.';
      setCampaignDbError(message);
      return { ok: false, error: message, storageMode: res.storageMode };
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setCampaignDbError(message);
      return {
        ok: false,
        error: message,
        storageMode: dbStatus.canPersistToCloud ? 'firestore' : 'demo-local',
      };
    }
  };

  const handleCycleCampaignStatus = async (
    campaign: SocialCampaign
  ): Promise<DatabaseOperationResult<SocialCampaign>> => {
    setCampaignDbError(null);
    const order: CampaignDoc['status'][] = ['Draft', 'Queued', 'Paused', 'Completed'];
    const currentNormalized: CampaignDoc['status'] =
      campaign.status === 'Queued (Local)' ? 'Queued' : campaign.status;
    const nextStatus = order[(order.indexOf(currentNormalized) + 1) % order.length];

    if (!cloudCampaignIds.has(campaign.id)) {
      const updatedLocal = loadSocialCampaigns().map((item) =>
        item.id === campaign.id ? { ...item, status: nextStatus } : item
      );
      saveSocialCampaigns(updatedLocal);
      setSocialCampaigns((prev) =>
        prev.map((item) => (item.id === campaign.id ? { ...item, status: nextStatus } : item))
      );
      return {
        ok: true,
        storageMode: dbStatus.canPersistToCloud ? 'firestore' : 'demo-local',
        data: { ...campaign, status: nextStatus },
      };
    }

    try {
      const res = await workspaceRepositories.updateCampaignStatus(
        campaign.id,
        nextStatus,
        session.uid
      );
      if (!res.ok) {
        const message = res.error || 'Unable to update campaign status.';
        setCampaignDbError(message);
        return { ok: false, error: message, storageMode: res.storageMode };
      }
      await refreshSocialCampaigns();
      return {
        ok: true,
        storageMode: res.storageMode,
        data: { ...campaign, status: nextStatus },
      };
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setCampaignDbError(message);
      return {
        ok: false,
        error: message,
        storageMode: dbStatus.canPersistToCloud ? 'firestore' : 'demo-local',
      };
    }
  };

  const handleDeleteCampaign = async (
    campaign: SocialCampaign
  ): Promise<DatabaseOperationResult<void>> => {
    setCampaignDbError(null);
    if (!cloudCampaignIds.has(campaign.id)) {
      const updatedLocal = loadSocialCampaigns().filter((item) => item.id !== campaign.id);
      saveSocialCampaigns(updatedLocal);
      setSocialCampaigns((prev) => prev.filter((item) => item.id !== campaign.id));
      return {
        ok: true,
        storageMode: dbStatus.canPersistToCloud ? 'firestore' : 'demo-local',
      };
    }

    try {
      const res = await workspaceRepositories.deleteCampaign(campaign.id, session.uid);
      if (!res.ok) {
        const message = res.error || 'Unable to delete campaign from Firestore.';
        setCampaignDbError(message);
        return { ok: false, error: message, storageMode: res.storageMode };
      }
      await refreshSocialCampaigns();
      return { ok: true, storageMode: res.storageMode };
    } catch (error) {
      const message = formatFirestoreUserError(error);
      setCampaignDbError(message);
      return {
        ok: false,
        error: message,
        storageMode: dbStatus.canPersistToCloud ? 'firestore' : 'demo-local',
      };
    }
  };

  const handleSaveRules = (next: AutomationRule[]) => {
    setAutomationRules(next);
    saveAutomationRules(next);
  };

  const handleResetAll = () => {
    resetAllLocalDashboardData();
    setOffers(loadManagedOffers());
    setNetworks(loadManagedNetworks());
    setLocalDrafts(loadLocalArticleDrafts());
    setCalendarTasks(loadCalendarTasks());
    setSocialCampaigns(loadSocialCampaigns());
    setAutomationRules(loadAutomationRules());
  };

  const activeItem = SIDEBAR_ITEMS.find((item) => item.id === activeSection) || SIDEBAR_ITEMS[0];
  const ownerInitials = (session.displayName || session.email || 'O')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const renderSidebarNav = () => (
    <div className="flex flex-col h-full bg-[#0A101C] text-slate-200 select-none">
      {/* Sidebar Brand Lockup */}
      <div className="px-5 h-[72px] flex items-center justify-between border-b border-[#263449] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <FinovaXLogo size="sm" />
        </div>

        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close dashboard navigation"
          className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:bg-[#151F30] hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav
        aria-label="Owner Dashboard Navigation"
        className="flex-1 overflow-y-auto px-3.5 py-5 space-y-1"
      >
        {SIDEBAR_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                setActiveSection(item.id);
                setMobileNavOpen(false);
              }}
              className={`group relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-150 cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A101C] ${
                active
                  ? 'bg-[#10B981]/20 text-white font-semibold border border-[#10B981]/40 shadow-xs'
                  : 'text-[#94A3B8] border border-transparent hover:bg-[#151F30] hover:text-white'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#10B981]"
                />
              )}
              <Icon
                className={`w-4 h-4 shrink-0 transition-colors ${
                  active ? 'text-[#10B981]' : 'text-slate-400 group-hover:text-[#10B981]'
                }`}
                aria-hidden="true"
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Pinned Sidebar Owner Footer */}
      <div className="p-4 border-t border-[#263449] space-y-3 shrink-0 bg-[#0B1220]/60">
        <div className="flex items-center gap-3 rounded-xl bg-[#151F30] border border-[#263449] p-2.5">
          <div className="w-8 h-8 rounded-full bg-[#1C293B] border border-[#10B981]/40 text-[#10B981] font-display font-bold text-xs flex items-center justify-center shrink-0">
            {ownerInitials || 'OW'}
          </div>
          <div className="min-w-0 text-xs space-y-0.5">
            <p className="font-semibold text-white truncate">{session.displayName}</p>
            <p className="text-[11px] text-[#94A3B8] truncate">{session.role}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleManualSignOut}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#151F30] hover:bg-[#1C293B] border border-[#263449] text-white text-xs font-semibold transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0B1220] text-[#F8FAFC]">
      {/* Fixed Desktop Navy Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:w-[264px] z-40 border-r border-[#263449] shadow-[4px_0_24px_rgba(0,0,0,0.3)]">
        {renderSidebarNav()}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[272px] h-full shadow-2xl">{renderSidebarNav()}</div>
          <div
            className="flex-1 bg-[#0B1220]/80 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}

      {/* Main Workspace */}
      <div className="min-h-screen flex flex-col lg:pl-[264px]">
        {/* Top Workspace Header */}
        <header className="sticky top-0 z-30 bg-[#151F30]/95 backdrop-blur-md border-b border-[#263449] h-[72px] px-4 sm:px-8 flex items-center justify-between gap-4 shadow-[0_1px_3px_rgba(0,0,0,0.3)]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open dashboard menu"
              className="lg:hidden p-2 rounded-xl border border-[#263449] bg-[#1C293B] text-white hover:bg-[#263449] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#94A3B8]">
                <span>FinovaX Owner Console</span>
                <span aria-hidden="true">/</span>
                <span className="font-semibold text-[#10B981] truncate">
                  {activeItem.label}
                </span>
              </div>
              <h1 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
                {activeItem.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {/* Owner Profile Summary */}
            <div className="hidden md:flex items-center gap-2.5 pr-3 border-r border-[#263449]">
              <div className="w-8 h-8 rounded-full bg-[#1C293B] text-[#10B981] font-display font-bold text-xs flex items-center justify-center shrink-0 ring-2 ring-[#10B981]/30">
                {ownerInitials || 'OW'}
              </div>
              <div className="text-left leading-tight max-w-[180px]">
                <p className="text-xs font-semibold text-white truncate">
                  {session.displayName}
                </p>
                <p className="inline-flex items-center gap-1 text-[11px] text-[#94A3B8] truncate max-w-full">
                  <ShieldCheck
                    className={`w-3 h-3 shrink-0 ${
                      session.authMode === 'firebase' && session.emailVerified
                        ? 'text-[#10B981]'
                        : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{session.email}</span>
                </p>
              </div>
            </div>

            <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />

            <button
              type="button"
              onClick={() => onNavigatePublic('home')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#263449] bg-[#1C293B] hover:border-[#10B981] hover:bg-[#263449] text-xs font-semibold text-white whitespace-nowrap transition-colors cursor-pointer shadow-xs"
            >
              <span>Public Website</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={handleManualSignOut}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shadow-xs"
            >
              <LogOut className="w-3.5 h-3.5 text-white" aria-hidden="true" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        {/* Section Content */}
        <main className="dashboard-workspace flex-1 p-4 sm:p-6 lg:p-8 max-w-[1320px] w-full mx-auto">
          {activeSection === 'overview' && (
            <>
              <FirestoreHealthPanel authMode={session.authMode} />
              <DashboardOverview
              offers={offers}
              localDrafts={localDrafts}
              freshPublicCount={freshPublicArticleCount}
              archivedBaselineCount={archivedBaselineArticles.length}
              dbStatus={dbStatus}
              autopilotOverview={autopilotOverview}
              isLoadingAutopilot={isLoadingAutopilot}
              autopilotError={autopilotError}
              autopilotNotice={autopilotNotice}
              isRunningAutopilotCycle={isRunningAutopilotCycle}
              autopilotSettingsSaving={autopilotSettingsSaving}
              onDismissAutopilotError={() => setAutopilotError(null)}
              onDismissAutopilotNotice={() => setAutopilotNotice(null)}
              onToggleAutopilot={handleToggleAutopilotAutomation}
              onRunAutopilotCycle={handleRunAutopilotCycle}
              onRefreshAutopilot={refreshAutopilotOverview}
              onOpenAutopilotTab={navigateToAutopilotTab}
              onSelectSection={setActiveSection}
              />
            </>
          )}

          {activeSection === 'ai-article-autopilot' && (
            <AIArticleAutopilotSection
              existingWorkspaceDrafts={localDrafts}
              offers={offers}
              preselectedOfferForBuilder={preselectedOfferForBuilder}
              onClearPreselectedOffer={() => setPreselectedOfferForBuilder(null)}
              dbStatus={dbStatus}
              sharedOverview={autopilotOverview}
              requestedTab={requestedAutopilotTab}
              onClearRequestedTab={() => setRequestedAutopilotTab(null)}
              onRefreshSharedOverview={refreshAutopilotOverview}
              onSyncDraftToBlogManager={handleSyncAutopilotDraftToBlogManager}
              onNavigatePublic={onNavigatePublic}
              onSelectBlogManager={() => setActiveSection('content-manager')}
            />
          )}

          {activeSection === 'affiliate-networks' && (
            <AffiliateNetworksSection
              networks={networks}
              dbStatus={dbStatus}
              isLoading={isLoadingNetworks}
              dbError={networkDbError}
              onCreateNetwork={handleCreateNetwork}
              onUpdateNetwork={handleUpdateNetwork}
              onChangeNetworkStatus={handleChangeNetworkStatus}
              onDeleteNetwork={handleDeleteNetwork}
              onResetNetworks={handleResetNetworks}
            />
          )}

          {activeSection === 'manage-offers' && (
            <ManageOffersSection
              offers={offers}
              dbStatus={dbStatus}
              isLoading={isLoadingOffers}
              dbError={offerDbError}
              onCreateOffer={handleCreateOffer}
              onUpdateOffer={handleUpdateOffer}
              onToggleOfferStatus={handleToggleOfferStatus}
              onDeleteOffer={handleDeleteOffer}
              onResetOffers={handleResetOffers}
              onBuildOfferArticle={(offer) => {
                setPreselectedOfferForBuilder(offer);
                setActiveSection('ai-article-autopilot');
              }}
            />
          )}

          {activeSection === 'ai-content-studio' && (
            <AIContentStudioSection
              dbStatus={dbStatus}
              onSaveDraft={handleCreateArticleDraft}
              onSelectSection={setActiveSection}
            />
          )}

          {activeSection === 'content-manager' && (
            <ContentManagerSection
              localDrafts={localDrafts}
              archivedBaselineArticles={archivedBaselineArticles}
              dbStatus={dbStatus}
              isLoading={isLoadingArticles}
              dbError={articleDbError}
              onCreateDraft={handleCreateArticleDraft}
              onUpdateDraft={handleUpdateArticleDraft}
              onToggleDraftStatus={handleToggleArticleStatus}
              onDeleteDraft={handleDeleteArticleDraft}
              onNavigatePublic={onNavigatePublic}
            />
          )}

          {activeSection === 'marketing-calendar' && (
            <MarketingCalendarSection
              tasks={calendarTasks}
              dbStatus={dbStatus}
              isLoading={isLoadingCalendarTasks}
              dbError={calendarDbError}
              onCreateTask={handleCreateCalendarTask}
              onCycleTaskStatus={handleCycleCalendarTaskStatus}
              onDeleteTask={handleDeleteCalendarTask}
            />
          )}

          {activeSection === 'social-campaigns' && (
            <SocialCampaignsSection
              campaigns={socialCampaigns}
              dbStatus={dbStatus}
              isLoading={isLoadingCampaigns}
              dbError={campaignDbError}
              onCreateCampaign={handleCreateCampaign}
              onUpdateCampaign={handleUpdateCampaign}
              onCycleCampaignStatus={handleCycleCampaignStatus}
              onDeleteCampaign={handleDeleteCampaign}
            />
          )}

          {activeSection === 'link-tracking' && (
            <LinkTrackingSection
              offers={offers}
              affiliateClicks={affiliateClicks}
              dbStatus={dbStatus}
              isLoading={isLoadingOffers || isLoadingClicks}
              dbError={offerDbError || clicksDbError}
              onRefreshTracking={handleRefreshClickTracking}
            />
          )}

          {activeSection === 'conversion-tracking' && (
            <ConversionTrackingSection
              conversions={conversions}
              commissions={commissions}
              affiliateClicks={affiliateClicks}
              dbStatus={dbStatus}
              isLoading={isLoadingConversions || isLoadingCommissions || isLoadingClicks}
              dbError={conversionsDbError || commissionsDbError || clicksDbError}
              onRefreshConversions={handleRefreshConversionTracking}
            />
          )}

          {activeSection === 'commission-reports' && (
            <CommissionReportsSection
              commissions={commissions}
              conversions={conversions}
              affiliateClicks={affiliateClicks}
              dbStatus={dbStatus}
              isLoading={isLoadingCommissions || isLoadingConversions || isLoadingClicks}
              dbError={commissionsDbError || conversionsDbError || clicksDbError}
              onRefreshReports={handleRefreshConversionTracking}
            />
          )}

          {activeSection === 'automation-center' && (
            <AutomationCenterSection
              rules={automationRules}
              offers={offers}
              onSaveRules={handleSaveRules}
            />
          )}

          {activeSection === 'settings' && (
            <OwnerSettingsSection
              session={session}
              offers={offers}
              dbStatus={dbStatus}
              securitySettings={securitySettings}
              isLoadingSecuritySettings={isLoadingSecuritySettings}
              securitySettingsError={securitySettingsError}
              onSaveSecuritySettings={handleSaveSecuritySettings}
              activeSessions={activeSessions}
              recentSecurityEvents={recentSecurityEvents}
              isLoadingSessions={isLoadingSessions}
              sessionsError={sessionsError}
              revokingSessionId={revokingSessionId}
              isRevokingAllOtherSessions={isRevokingAllOtherSessions}
              onRefreshSessions={loadSessionsData}
              onRevokeSession={handleRevokeSingleSession}
              onRevokeAllOtherSessions={handleRevokeAllOthers}
              onResetAllData={handleResetAll}
            />
          )}
        </main>
      </div>

      <InactivityWarningModal
        open={warningVisible}
        secondsRemaining={secondsRemaining}
        totalWarningSeconds={securitySettings.warningBeforeLogoutSeconds}
        onStayLoggedIn={stayLoggedIn}
        onSignOutNow={handleManualSignOut}
      />
    </div>
  );
}
