import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  DEMO_CONVERSIONS,
  DEMO_NETWORKS,
  DEMO_WEEKLY_PERFORMANCE,
} from '../../data/dashboardDemo';
import {
  OperationType,
  getFirebaseInstances,
  handleFirestoreError,
} from '../firebase/firebaseClient';
import {
  loadCalendarTasks,
  loadLocalArticleDrafts,
  loadSocialCampaigns,
  saveCalendarTasks,
  saveLocalArticleDrafts,
  saveSocialCampaigns,
} from '../storageService';
import { CalendarTask } from '../../types/dashboard';
import {
  AffiliateClickDoc,
  AffiliateNetworkDoc,
  ArticleDoc,
  ArticleDraftMutationInput,
  CALENDAR_CATEGORY_PREFIX,
  CalendarTaskMutationInput,
  CampaignDoc,
  CampaignMutationInput,
  CommissionDoc,
  ConversionDoc,
  DatabaseOperationResult,
  FIRESTORE_COLLECTIONS,
  WorkspaceSettingDoc,
  calendarChannelToCampaignPlatform,
  calendarStatusToCampaignStatus,
  decodeCampaignDocToCalendarTask,
  formatIsoDateOrTimestamp,
  isValidFirestoreId,
  validateAndSanitizeArticleDraftInput,
  validateAndSanitizeCalendarTaskInput,
  validateAndSanitizeCampaignInput,
} from './collections';

export interface WorkspaceRepositories {
  listAffiliateNetworks(ownerId?: string): Promise<DatabaseOperationResult<AffiliateNetworkDoc[]>>;
  listArticles(ownerId?: string): Promise<DatabaseOperationResult<ArticleDoc[]>>;
  createArticleDraft(
    input: ArticleDraftMutationInput,
    ownerId?: string,
    allowedCategories?: string[]
  ): Promise<DatabaseOperationResult<ArticleDoc>>;
  saveArticleDraft(
    draft: Omit<ArticleDoc, 'ownerId' | 'updatedAt'> & { ownerId?: string }
  ): Promise<DatabaseOperationResult<ArticleDoc>>;
  updateArticleDraft(
    id: string,
    input: ArticleDraftMutationInput,
    ownerId?: string,
    allowedCategories?: string[]
  ): Promise<DatabaseOperationResult<ArticleDoc>>;
  updateArticleStatus(
    id: string,
    status: 'Draft' | 'Published',
    ownerId?: string
  ): Promise<DatabaseOperationResult<void>>;
  deleteArticle(id: string, ownerId?: string): Promise<DatabaseOperationResult<void>>;
  listCampaigns(ownerId?: string): Promise<DatabaseOperationResult<CampaignDoc[]>>;
  createCampaign(
    input: CampaignMutationInput,
    ownerId?: string
  ): Promise<DatabaseOperationResult<CampaignDoc>>;
  updateCampaign(
    id: string,
    input: CampaignMutationInput,
    ownerId?: string
  ): Promise<DatabaseOperationResult<CampaignDoc>>;
  updateCampaignStatus(
    id: string,
    status: CampaignDoc['status'],
    ownerId?: string
  ): Promise<DatabaseOperationResult<void>>;
  deleteCampaign(id: string, ownerId?: string): Promise<DatabaseOperationResult<void>>;
  saveCampaign(
    campaign: Omit<CampaignDoc, 'ownerId' | 'updatedAt'> & { ownerId?: string }
  ): Promise<DatabaseOperationResult<CampaignDoc>>;
  listCalendarTasks(ownerId?: string): Promise<DatabaseOperationResult<CalendarTask[]>>;
  createCalendarTask(
    input: CalendarTaskMutationInput,
    ownerId?: string
  ): Promise<DatabaseOperationResult<CalendarTask>>;
  updateCalendarTaskStatus(
    id: string,
    status: CalendarTask['status'],
    ownerId?: string
  ): Promise<DatabaseOperationResult<void>>;
  deleteCalendarTask(id: string, ownerId?: string): Promise<DatabaseOperationResult<void>>;
  listAffiliateClicks(ownerId?: string): Promise<DatabaseOperationResult<AffiliateClickDoc[]>>;
  listConversions(ownerId?: string): Promise<DatabaseOperationResult<ConversionDoc[]>>;
  listCommissions(ownerId?: string): Promise<DatabaseOperationResult<CommissionDoc[]>>;
  getSettings(ownerId?: string): Promise<DatabaseOperationResult<WorkspaceSettingDoc>>;
  saveSettings(
    settings: Omit<WorkspaceSettingDoc, 'updatedAt'>
  ): Promise<DatabaseOperationResult<WorkspaceSettingDoc>>;
}

function getDemoSettings(): WorkspaceSettingDoc {
  return {
    id: 'workspace-default',
    ownerId: 'demo-owner',
    publicDemoNoticeEnabled: true,
    autoPublishOffersEnabled: false,
    defaultCountry: 'United States',
    updatedAt: new Date().toISOString().slice(0, 10),
  };
}

export class LocalDemoWorkspaceRepositories implements WorkspaceRepositories {
  private readonly mode = 'demo-local' as const;

  async listAffiliateNetworks(): Promise<DatabaseOperationResult<AffiliateNetworkDoc[]>> {
    return {
      ok: true,
      storageMode: this.mode,
      data: DEMO_NETWORKS.map((net) => ({
        id: net.id,
        ownerId: 'demo-owner',
        name: net.name,
        verticals: net.verticals,
        trackingProtocol: net.trackingProtocol,
        status: 'Demo Placeholder',
        isDemoSeed: true,
        updatedAt: '2026-12-10',
      })),
    };
  }

  async listArticles(): Promise<DatabaseOperationResult<ArticleDoc[]>> {
    const drafts = loadLocalArticleDrafts();
    return {
      ok: true,
      storageMode: this.mode,
      data: drafts.map((d) => ({
        id: d.id,
        ownerId: 'demo-owner',
        slug: d.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'untitled-draft',
        title: d.title,
        categoryLabel: d.categoryLabel,
        status: d.status,
        summary: d.summary,
        bodyMarkdown: d.bodyMarkdown ?? d.summary,
        isDemoSeed: false,
        updatedAt: d.updatedAt,
      })),
    };
  }

  async createArticleDraft(
    input: ArticleDraftMutationInput,
    _ownerId?: string,
    allowedCategories?: string[]
  ): Promise<DatabaseOperationResult<ArticleDoc>> {
    const validated = validateAndSanitizeArticleDraftInput(input, allowedCategories);
    if (!validated.ok) {
      return { ok: false, storageMode: this.mode, error: validated.error };
    }

    const id = `draft-${Date.now()}`;
    return this.saveArticleDraft({
      id,
      slug: validated.sanitized.slug,
      title: validated.sanitized.title,
      categoryLabel: validated.sanitized.categoryLabel,
      status: 'Draft',
      summary: validated.sanitized.summary,
      bodyMarkdown: validated.sanitized.bodyMarkdown,
      isDemoSeed: false,
    });
  }

  async saveArticleDraft(
    draft: Omit<ArticleDoc, 'ownerId' | 'updatedAt'> & { ownerId?: string }
  ): Promise<DatabaseOperationResult<ArticleDoc>> {
    const current = loadLocalArticleDrafts();
    const updatedAt = new Date().toISOString().slice(0, 10);
    const nextItem = {
      id: draft.id,
      title: draft.title,
      categoryLabel: draft.categoryLabel,
      status: draft.status,
      source: 'local-draft' as const,
      updatedAt,
      summary: draft.summary,
      bodyMarkdown: draft.bodyMarkdown,
    };
    const exists = current.some((d) => d.id === draft.id);
    saveLocalArticleDrafts(
      exists ? current.map((d) => (d.id === draft.id ? nextItem : d)) : [nextItem, ...current]
    );
    return {
      ok: true,
      storageMode: this.mode,
      data: {
        ...draft,
        ownerId: 'demo-owner',
        updatedAt,
      },
    };
  }

  async updateArticleDraft(
    id: string,
    input: ArticleDraftMutationInput,
    _ownerId?: string,
    allowedCategories?: string[]
  ): Promise<DatabaseOperationResult<ArticleDoc>> {
    const validated = validateAndSanitizeArticleDraftInput(input, allowedCategories);
    if (!validated.ok) {
      return { ok: false, storageMode: this.mode, error: validated.error };
    }

    const current = loadLocalArticleDrafts();
    const existing = current.find((d) => d.id === id);
    if (!existing) {
      return {
        ok: false,
        storageMode: this.mode,
        error: 'Draft not found in local Demo Mode storage.',
      };
    }

    const updatedAt = new Date().toISOString().slice(0, 10);
    const nextItem = {
      ...existing,
      title: validated.sanitized.title,
      categoryLabel: validated.sanitized.categoryLabel,
      summary: validated.sanitized.summary,
      bodyMarkdown: validated.sanitized.bodyMarkdown,
      updatedAt,
    };
    saveLocalArticleDrafts(current.map((d) => (d.id === id ? nextItem : d)));

    return {
      ok: true,
      storageMode: this.mode,
      data: {
        id,
        ownerId: 'demo-owner',
        slug: validated.sanitized.slug,
        title: validated.sanitized.title,
        categoryLabel: validated.sanitized.categoryLabel,
        status: existing.status,
        summary: validated.sanitized.summary,
        bodyMarkdown: validated.sanitized.bodyMarkdown,
        isDemoSeed: false,
        updatedAt,
      },
    };
  }

  async updateArticleStatus(
    id: string,
    status: 'Draft' | 'Published'
  ): Promise<DatabaseOperationResult<void>> {
    const current = loadLocalArticleDrafts();
    saveLocalArticleDrafts(
      current.map((d) =>
        d.id === id
          ? { ...d, status, updatedAt: new Date().toISOString().slice(0, 10) }
          : d
      )
    );
    return { ok: true, storageMode: this.mode };
  }

  async deleteArticle(id: string): Promise<DatabaseOperationResult<void>> {
    const current = loadLocalArticleDrafts();
    saveLocalArticleDrafts(current.filter((d) => d.id !== id));
    return { ok: true, storageMode: this.mode };
  }

  async listCampaigns(): Promise<DatabaseOperationResult<CampaignDoc[]>> {
    const local = loadSocialCampaigns();
    return {
      ok: true,
      storageMode: this.mode,
      data: local.map((c) => ({
        id: c.id,
        ownerId: 'demo-owner',
        platform: c.platform,
        title: c.title,
        targetCategory: c.targetCategory,
        status: c.status === 'Queued (Local)' ? 'Queued' : c.status,
        scheduledDate: c.scheduledDate,
        isDemoSeed: true,
        updatedAt: c.scheduledDate,
      })),
    };
  }

  async createCampaign(
    input: CampaignMutationInput
  ): Promise<DatabaseOperationResult<CampaignDoc>> {
    const validated = validateAndSanitizeCampaignInput(input);
    if (!validated.ok) {
      return { ok: false, storageMode: this.mode, error: validated.error };
    }
    const id = `soc-${Date.now()}`;
    return this.saveCampaign({
      id,
      platform: validated.sanitized.platform,
      title: validated.sanitized.title,
      targetCategory: validated.sanitized.targetCategory,
      status: validated.sanitized.status,
      scheduledDate: validated.sanitized.scheduledDate,
      isDemoSeed: false,
    });
  }

  async updateCampaign(
    id: string,
    input: CampaignMutationInput
  ): Promise<DatabaseOperationResult<CampaignDoc>> {
    const validated = validateAndSanitizeCampaignInput(input);
    if (!validated.ok) {
      return { ok: false, storageMode: this.mode, error: validated.error };
    }
    const current = loadSocialCampaigns();
    const existing = current.find((c) => c.id === id);
    if (!existing) {
      return { ok: false, storageMode: this.mode, error: 'Campaign not found in Demo Mode storage.' };
    }
    saveSocialCampaigns(
      current.map((c) =>
        c.id === id
          ? {
              ...c,
              platform: validated.sanitized.platform,
              title: validated.sanitized.title,
              targetCategory: validated.sanitized.targetCategory,
              status: validated.sanitized.status,
              scheduledDate: validated.sanitized.scheduledDate,
            }
          : c
      )
    );
    return {
      ok: true,
      storageMode: this.mode,
      data: {
        id,
        ownerId: 'demo-owner',
        platform: validated.sanitized.platform,
        title: validated.sanitized.title,
        targetCategory: validated.sanitized.targetCategory,
        status: validated.sanitized.status,
        scheduledDate: validated.sanitized.scheduledDate,
        isDemoSeed: false,
        updatedAt: new Date().toISOString().slice(0, 10),
      },
    };
  }

  async updateCampaignStatus(
    id: string,
    status: CampaignDoc['status']
  ): Promise<DatabaseOperationResult<void>> {
    const current = loadSocialCampaigns();
    saveSocialCampaigns(
      current.map((c) => (c.id === id ? { ...c, status } : c))
    );
    return { ok: true, storageMode: this.mode };
  }

  async deleteCampaign(id: string): Promise<DatabaseOperationResult<void>> {
    const current = loadSocialCampaigns();
    saveSocialCampaigns(current.filter((c) => c.id !== id));
    return { ok: true, storageMode: this.mode };
  }

  async saveCampaign(
    campaign: Omit<CampaignDoc, 'ownerId' | 'updatedAt'> & { ownerId?: string }
  ): Promise<DatabaseOperationResult<CampaignDoc>> {
    const current = loadSocialCampaigns();
    saveSocialCampaigns([
      {
        id: campaign.id,
        platform: campaign.platform,
        title: campaign.title,
        targetCategory: campaign.targetCategory,
        status: campaign.status,
        scheduledDate: campaign.scheduledDate,
      },
      ...current.filter((item) => item.id !== campaign.id),
    ]);
    return {
      ok: true,
      storageMode: this.mode,
      data: {
        ...campaign,
        ownerId: 'demo-owner',
        updatedAt: new Date().toISOString().slice(0, 10),
      },
    };
  }

  async listCalendarTasks(): Promise<DatabaseOperationResult<CalendarTask[]>> {
    return {
      ok: true,
      storageMode: this.mode,
      data: loadCalendarTasks(),
    };
  }

  async createCalendarTask(
    input: CalendarTaskMutationInput
  ): Promise<DatabaseOperationResult<CalendarTask>> {
    const validated = validateAndSanitizeCalendarTaskInput(input);
    if (!validated.ok) {
      return { ok: false, storageMode: this.mode, error: validated.error };
    }
    const newTask: CalendarTask = {
      id: `cal-${Date.now()}`,
      date: validated.sanitized.date,
      title: validated.sanitized.title,
      channel: validated.sanitized.channel,
      status: 'Planned',
    };
    const current = loadCalendarTasks();
    saveCalendarTasks([newTask, ...current]);
    return {
      ok: true,
      storageMode: this.mode,
      data: newTask,
    };
  }

  async updateCalendarTaskStatus(
    id: string,
    status: CalendarTask['status']
  ): Promise<DatabaseOperationResult<void>> {
    const current = loadCalendarTasks();
    saveCalendarTasks(
      current.map((t) => (t.id === id ? { ...t, status } : t))
    );
    return { ok: true, storageMode: this.mode };
  }

  async deleteCalendarTask(id: string): Promise<DatabaseOperationResult<void>> {
    const current = loadCalendarTasks();
    saveCalendarTasks(current.filter((t) => t.id !== id));
    return { ok: true, storageMode: this.mode };
  }

  async listAffiliateClicks(): Promise<DatabaseOperationResult<AffiliateClickDoc[]>> {
    return {
      ok: true,
      storageMode: this.mode,
      data: DEMO_WEEKLY_PERFORMANCE.map((pt, index) => ({
        id: `click-demo-${index + 1}`,
        ownerId: 'demo-owner',
        offerId: 'offer-demo-1',
        categorySlug: 'credit-cards',
        sourcePath: `/#/credit-cards?period=${pt.label.toLowerCase()}`,
        isDemoSeed: true,
        createdAt: '2026-12-10',
      })),
    };
  }

  async listConversions(): Promise<DatabaseOperationResult<ConversionDoc[]>> {
    return {
      ok: true,
      storageMode: this.mode,
      data: DEMO_CONVERSIONS.map((row) => ({
        id: row.id,
        ownerId: 'demo-owner',
        offerId: 'offer-demo-1',
        offerName: row.offerName,
        category: row.category,
        status: row.status,
        eventDate: row.date,
        isDemoSeed: true,
        updatedAt: row.date,
      })),
    };
  }

  async listCommissions(): Promise<DatabaseOperationResult<CommissionDoc[]>> {
    return {
      ok: true,
      storageMode: this.mode,
      data: DEMO_CONVERSIONS.map((row, idx) => ({
        id: `comm-demo-${idx + 1}`,
        ownerId: 'demo-owner',
        conversionId: row.id,
        amountCents: row.status === 'Approved' ? 5500 : row.status === 'Pending' ? 4500 : 0,
        currency: 'USD',
        payoutStatus: 'Demo',
        periodLabel: row.date.slice(0, 7),
        isDemoSeed: true,
        updatedAt: row.date,
      })),
    };
  }

  async getSettings(): Promise<DatabaseOperationResult<WorkspaceSettingDoc>> {
    return {
      ok: true,
      storageMode: this.mode,
      data: getDemoSettings(),
    };
  }

  async saveSettings(
    settings: Omit<WorkspaceSettingDoc, 'updatedAt'>
  ): Promise<DatabaseOperationResult<WorkspaceSettingDoc>> {
    return {
      ok: false,
      storageMode: this.mode,
      error:
        'Settings persistence to Firestore is not active in Demo Mode. Configure Firebase credentials to save cloud settings.',
      data: {
        ...settings,
        updatedAt: new Date().toISOString().slice(0, 10),
      },
    };
  }
}

export class FirestoreWorkspaceRepositories implements WorkspaceRepositories {
  private readonly mode = 'firestore' as const;

  private requireContext(ownerId?: string) {
    const instances = getFirebaseInstances();
    if (!instances) {
      throw new Error('Firebase is not configured.');
    }
    const uid = instances.auth.currentUser?.uid || ownerId;
    if (!uid || !isValidFirestoreId(uid)) {
      throw new Error('Authenticated owner session is required for Firestore access.');
    }
    return { db: instances.db, uid };
  }

  private async listScopedCollection<T>(
    collectionPath: string,
    ownerId: string | undefined,
    mapper: (id: string, data: Record<string, unknown>) => T
  ): Promise<DatabaseOperationResult<T[]>> {
    try {
      const { db, uid } = this.requireContext(ownerId);
      const q = query(
        collection(db, collectionPath),
        where('ownerId', '==', uid),
        limit(100)
      );
      const snap = await getDocs(q);
      return {
        ok: true,
        storageMode: this.mode,
        data: snap.docs.map((d) => mapper(d.id, d.data() as Record<string, unknown>)),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, collectionPath);
    }
  }

  async listAffiliateNetworks(ownerId?: string) {
    return this.listScopedCollection<AffiliateNetworkDoc>(
      FIRESTORE_COLLECTIONS.affiliateNetworks,
      ownerId,
      (id, data) => ({
        id,
        ownerId: String(data.ownerId ?? ''),
        name: String(data.name ?? ''),
        verticals: String(data.verticals ?? ''),
        trackingProtocol: String(data.trackingProtocol ?? ''),
        status: (data.status as AffiliateNetworkDoc['status']) ?? 'Demo Placeholder',
        isDemoSeed: Boolean(data.isDemoSeed),
        updatedAt: formatIsoDateOrTimestamp(data.updatedAt),
      })
    );
  }

  async listArticles(ownerId?: string) {
    const res = await this.listScopedCollection<ArticleDoc>(
      FIRESTORE_COLLECTIONS.articles,
      ownerId,
      (id, data) => ({
        id,
        ownerId: String(data.ownerId ?? ''),
        slug: String(data.slug ?? ''),
        title: String(data.title ?? ''),
        categoryLabel: String(data.categoryLabel ?? ''),
        status: data.status === 'Published' ? 'Published' : 'Draft',
        summary: String(data.summary ?? ''),
        bodyMarkdown: String(data.bodyMarkdown ?? ''),
        isDemoSeed: Boolean(data.isDemoSeed),
        updatedAt: formatIsoDateOrTimestamp(data.updatedAt),
      })
    );
    if (res.ok && res.data) {
      res.data = res.data
        .filter((item) => !item.isDemoSeed)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    return res;
  }

  async createArticleDraft(
    input: ArticleDraftMutationInput,
    ownerId?: string,
    allowedCategories?: string[]
  ): Promise<DatabaseOperationResult<ArticleDoc>> {
    const validated = validateAndSanitizeArticleDraftInput(input, allowedCategories);
    if (!validated.ok) {
      return { ok: false, storageMode: this.mode, error: validated.error };
    }

    const articleId = `draft-${Date.now()}`;
    return this.saveArticleDraft({
      id: articleId,
      ownerId,
      slug: validated.sanitized.slug,
      title: validated.sanitized.title,
      categoryLabel: validated.sanitized.categoryLabel,
      status: 'Draft',
      summary: validated.sanitized.summary,
      bodyMarkdown: validated.sanitized.bodyMarkdown,
      isDemoSeed: false,
    });
  }

  async saveArticleDraft(
    draft: Omit<ArticleDoc, 'ownerId' | 'updatedAt'> & { ownerId?: string }
  ): Promise<DatabaseOperationResult<ArticleDoc>> {
    const path = `${FIRESTORE_COLLECTIONS.articles}/${draft.id}`;
    try {
      const { db, uid } = this.requireContext(draft.ownerId);
      if (!isValidFirestoreId(draft.id)) {
        return { ok: false, storageMode: this.mode, error: 'Invalid article identifier.' };
      }
      const cleanSlug =
        draft.slug
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 160) || `draft-${Date.now()}`;

      await setDoc(doc(db, FIRESTORE_COLLECTIONS.articles, draft.id), {
        ownerId: uid,
        slug: cleanSlug,
        title: draft.title.trim().slice(0, 200),
        categoryLabel: draft.categoryLabel.trim().slice(0, 80),
        status: 'Draft',
        summary: draft.summary.slice(0, 1200),
        bodyMarkdown: draft.bodyMarkdown.slice(0, 25000),
        isDemoSeed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        ok: true,
        storageMode: this.mode,
        data: {
          ...draft,
          slug: cleanSlug,
          status: 'Draft',
          ownerId: uid,
          updatedAt: new Date().toISOString().slice(0, 10),
        },
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  async updateArticleDraft(
    id: string,
    input: ArticleDraftMutationInput,
    ownerId?: string,
    allowedCategories?: string[]
  ): Promise<DatabaseOperationResult<ArticleDoc>> {
    if (!isValidFirestoreId(id)) {
      return { ok: false, storageMode: this.mode, error: 'Invalid article identifier.' };
    }

    const validated = validateAndSanitizeArticleDraftInput(input, allowedCategories);
    if (!validated.ok) {
      return { ok: false, storageMode: this.mode, error: validated.error };
    }

    const path = `${FIRESTORE_COLLECTIONS.articles}/${id}`;
    try {
      const { db, uid } = this.requireContext(ownerId);
      // Update only editable content fields and updatedAt so document ID, ownerId, createdAt, and status remain intact
      await updateDoc(doc(db, FIRESTORE_COLLECTIONS.articles, id), {
        slug: validated.sanitized.slug,
        title: validated.sanitized.title,
        categoryLabel: validated.sanitized.categoryLabel,
        summary: validated.sanitized.summary,
        bodyMarkdown: validated.sanitized.bodyMarkdown,
        updatedAt: serverTimestamp(),
      });

      return {
        ok: true,
        storageMode: this.mode,
        data: {
          id,
          ownerId: uid,
          slug: validated.sanitized.slug,
          title: validated.sanitized.title,
          categoryLabel: validated.sanitized.categoryLabel,
          status: 'Draft',
          summary: validated.sanitized.summary,
          bodyMarkdown: validated.sanitized.bodyMarkdown,
          isDemoSeed: false,
          updatedAt: new Date().toISOString().slice(0, 10),
        },
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async updateArticleStatus(
    id: string,
    status: 'Draft' | 'Published',
    ownerId?: string
  ): Promise<DatabaseOperationResult<void>> {
    if (!isValidFirestoreId(id)) {
      return { ok: false, storageMode: this.mode, error: 'Invalid article identifier.' };
    }
    const path = `${FIRESTORE_COLLECTIONS.articles}/${id}`;
    try {
      const { db } = this.requireContext(ownerId);
      await updateDoc(doc(db, FIRESTORE_COLLECTIONS.articles, id), {
        status,
        updatedAt: serverTimestamp(),
      });
      return { ok: true, storageMode: this.mode };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async deleteArticle(id: string, ownerId?: string): Promise<DatabaseOperationResult<void>> {
    if (!isValidFirestoreId(id)) {
      return { ok: false, storageMode: this.mode, error: 'Invalid article identifier.' };
    }
    const path = `${FIRESTORE_COLLECTIONS.articles}/${id}`;
    try {
      const { db } = this.requireContext(ownerId);
      await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.articles, id));
      return { ok: true, storageMode: this.mode };
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  async listCampaigns(ownerId?: string): Promise<DatabaseOperationResult<CampaignDoc[]>> {
    const collectionPath = FIRESTORE_COLLECTIONS.campaigns;
    try {
      const { db, uid } = this.requireContext(ownerId);
      const q = query(
        collection(db, collectionPath),
        where('ownerId', '==', uid),
        limit(100)
      );
      const snap = await getDocs(q);
      const itemsWithOrder: { doc: CampaignDoc; sortKey: number }[] = [];

      snap.docs.forEach((d) => {
        const data = d.data() as Record<string, unknown>;
        const targetCategory = String(data.targetCategory ?? '');
        if (targetCategory.startsWith(CALENDAR_CATEGORY_PREFIX)) {
          return;
        }
        const createdAt = data.createdAt as { toMillis?: () => number } | undefined;
        const sortKey =
          createdAt && typeof createdAt.toMillis === 'function'
            ? createdAt.toMillis()
            : 0;
        itemsWithOrder.push({
          sortKey,
          doc: {
            id: d.id,
            ownerId: String(data.ownerId ?? ''),
            platform: (data.platform as CampaignDoc['platform']) ?? 'LinkedIn',
            title: String(data.title ?? ''),
            targetCategory,
            status: (data.status as CampaignDoc['status']) ?? 'Draft',
            scheduledDate: String(data.scheduledDate ?? ''),
            isDemoSeed: Boolean(data.isDemoSeed),
            updatedAt: formatIsoDateOrTimestamp(data.updatedAt),
          },
        });
      });

      itemsWithOrder.sort((a, b) => b.sortKey - a.sortKey);

      return {
        ok: true,
        storageMode: this.mode,
        data: itemsWithOrder.map((entry) => entry.doc),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, collectionPath);
    }
  }

  async createCampaign(
    input: CampaignMutationInput,
    ownerId?: string
  ): Promise<DatabaseOperationResult<CampaignDoc>> {
    const validated = validateAndSanitizeCampaignInput(input);
    if (!validated.ok) {
      return { ok: false, storageMode: this.mode, error: validated.error };
    }

    const instances = getFirebaseInstances();
    if (!instances || !instances.auth.currentUser) {
      return {
        ok: false,
        storageMode: this.mode,
        error: 'Please sign in with your verified owner Firebase account to save campaigns.',
      };
    }

    const campaignId = `soc-${Date.now()}`;
    return this.saveCampaign({
      id: campaignId,
      ownerId,
      platform: validated.sanitized.platform,
      title: validated.sanitized.title,
      targetCategory: validated.sanitized.targetCategory,
      status: validated.sanitized.status,
      scheduledDate: validated.sanitized.scheduledDate,
      isDemoSeed: false,
    });
  }

  async updateCampaign(
    id: string,
    input: CampaignMutationInput,
    ownerId?: string
  ): Promise<DatabaseOperationResult<CampaignDoc>> {
    if (!isValidFirestoreId(id)) {
      return { ok: false, storageMode: this.mode, error: 'Invalid campaign identifier.' };
    }

    const validated = validateAndSanitizeCampaignInput(input);
    if (!validated.ok) {
      return { ok: false, storageMode: this.mode, error: validated.error };
    }

    const path = `${FIRESTORE_COLLECTIONS.campaigns}/${id}`;
    try {
      const { db, uid } = this.requireContext(ownerId);
      await updateDoc(doc(db, FIRESTORE_COLLECTIONS.campaigns, id), {
        platform: validated.sanitized.platform,
        title: validated.sanitized.title,
        targetCategory: validated.sanitized.targetCategory,
        status: validated.sanitized.status,
        scheduledDate: validated.sanitized.scheduledDate,
        updatedAt: serverTimestamp(),
      });
      return {
        ok: true,
        storageMode: this.mode,
        data: {
          id,
          ownerId: uid,
          platform: validated.sanitized.platform,
          title: validated.sanitized.title,
          targetCategory: validated.sanitized.targetCategory,
          status: validated.sanitized.status,
          scheduledDate: validated.sanitized.scheduledDate,
          isDemoSeed: false,
          updatedAt: new Date().toISOString().slice(0, 10),
        },
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async updateCampaignStatus(
    id: string,
    status: CampaignDoc['status'],
    ownerId?: string
  ): Promise<DatabaseOperationResult<void>> {
    if (!isValidFirestoreId(id)) {
      return { ok: false, storageMode: this.mode, error: 'Invalid campaign identifier.' };
    }
    const path = `${FIRESTORE_COLLECTIONS.campaigns}/${id}`;
    try {
      const { db } = this.requireContext(ownerId);
      await updateDoc(doc(db, FIRESTORE_COLLECTIONS.campaigns, id), {
        status,
        updatedAt: serverTimestamp(),
      });
      return { ok: true, storageMode: this.mode };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async deleteCampaign(id: string, ownerId?: string): Promise<DatabaseOperationResult<void>> {
    if (!isValidFirestoreId(id)) {
      return { ok: false, storageMode: this.mode, error: 'Invalid campaign identifier.' };
    }
    const path = `${FIRESTORE_COLLECTIONS.campaigns}/${id}`;
    try {
      const { db } = this.requireContext(ownerId);
      await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.campaigns, id));
      return { ok: true, storageMode: this.mode };
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  async saveCampaign(
    campaign: Omit<CampaignDoc, 'ownerId' | 'updatedAt'> & { ownerId?: string }
  ): Promise<DatabaseOperationResult<CampaignDoc>> {
    const path = `${FIRESTORE_COLLECTIONS.campaigns}/${campaign.id}`;
    try {
      const { db, uid } = this.requireContext(campaign.ownerId);
      if (!isValidFirestoreId(campaign.id)) {
        return { ok: false, storageMode: this.mode, error: 'Invalid campaign identifier.' };
      }
      await setDoc(doc(db, FIRESTORE_COLLECTIONS.campaigns, campaign.id), {
        ownerId: uid,
        platform: campaign.platform,
        title: campaign.title.slice(0, 200),
        targetCategory: campaign.targetCategory.slice(0, 80),
        status: campaign.status,
        scheduledDate: campaign.scheduledDate.slice(0, 32),
        isDemoSeed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        ok: true,
        storageMode: this.mode,
        data: {
          ...campaign,
          ownerId: uid,
          updatedAt: new Date().toISOString().slice(0, 10),
        },
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  async listCalendarTasks(ownerId?: string): Promise<DatabaseOperationResult<CalendarTask[]>> {
    const collectionPath = FIRESTORE_COLLECTIONS.campaigns;
    try {
      const { db, uid } = this.requireContext(ownerId);
      const q = query(
        collection(db, collectionPath),
        where('ownerId', '==', uid),
        limit(100)
      );
      const snap = await getDocs(q);
      const tasksWithOrder: { task: CalendarTask; sortKey: number }[] = [];

      snap.docs.forEach((d) => {
        const data = d.data() as Record<string, unknown>;
        const decoded = decodeCampaignDocToCalendarTask(d.id, data);
        if (!decoded) return;
        const createdAt = data.createdAt as { toMillis?: () => number } | undefined;
        const sortKey =
          createdAt && typeof createdAt.toMillis === 'function'
            ? createdAt.toMillis()
            : 0;
        tasksWithOrder.push({ task: decoded, sortKey });
      });

      tasksWithOrder.sort((a, b) => b.sortKey - a.sortKey);

      return {
        ok: true,
        storageMode: this.mode,
        data: tasksWithOrder.map((entry) => entry.task),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, collectionPath);
    }
  }

  async createCalendarTask(
    input: CalendarTaskMutationInput,
    ownerId?: string
  ): Promise<DatabaseOperationResult<CalendarTask>> {
    const validated = validateAndSanitizeCalendarTaskInput(input);
    if (!validated.ok) {
      return { ok: false, storageMode: this.mode, error: validated.error };
    }

    const instances = getFirebaseInstances();
    if (!instances || !instances.auth.currentUser) {
      return {
        ok: false,
        storageMode: this.mode,
        error: 'Please sign in with your verified owner Firebase account to save calendar tasks.',
      };
    }

    const taskId = `cal-${Date.now()}`;
    const path = `${FIRESTORE_COLLECTIONS.campaigns}/${taskId}`;
    try {
      const { db, uid } = this.requireContext(ownerId);
      if (!isValidFirestoreId(taskId)) {
        return { ok: false, storageMode: this.mode, error: 'Invalid calendar task identifier.' };
      }

      await setDoc(doc(db, FIRESTORE_COLLECTIONS.campaigns, taskId), {
        ownerId: uid,
        platform: calendarChannelToCampaignPlatform(validated.sanitized.channel),
        title: validated.sanitized.title,
        targetCategory: `${CALENDAR_CATEGORY_PREFIX}${validated.sanitized.channel}`,
        status: 'Draft',
        scheduledDate: validated.sanitized.date,
        isDemoSeed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return {
        ok: true,
        storageMode: this.mode,
        data: {
          id: taskId,
          date: validated.sanitized.date,
          title: validated.sanitized.title,
          channel: validated.sanitized.channel,
          status: 'Planned',
        },
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  async updateCalendarTaskStatus(
    id: string,
    status: CalendarTask['status'],
    ownerId?: string
  ): Promise<DatabaseOperationResult<void>> {
    if (!isValidFirestoreId(id)) {
      return { ok: false, storageMode: this.mode, error: 'Invalid calendar task identifier.' };
    }
    const path = `${FIRESTORE_COLLECTIONS.campaigns}/${id}`;
    try {
      const { db } = this.requireContext(ownerId);
      await updateDoc(doc(db, FIRESTORE_COLLECTIONS.campaigns, id), {
        status: calendarStatusToCampaignStatus(status),
        updatedAt: serverTimestamp(),
      });
      return { ok: true, storageMode: this.mode };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async deleteCalendarTask(id: string, ownerId?: string): Promise<DatabaseOperationResult<void>> {
    if (!isValidFirestoreId(id)) {
      return { ok: false, storageMode: this.mode, error: 'Invalid calendar task identifier.' };
    }
    const path = `${FIRESTORE_COLLECTIONS.campaigns}/${id}`;
    try {
      const { db } = this.requireContext(ownerId);
      await deleteDoc(doc(db, FIRESTORE_COLLECTIONS.campaigns, id));
      return { ok: true, storageMode: this.mode };
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  async listAffiliateClicks(ownerId?: string): Promise<DatabaseOperationResult<AffiliateClickDoc[]>> {
    const path = FIRESTORE_COLLECTIONS.affiliateClicks;
    try {
      const { db, uid } = this.requireContext(ownerId);
      const q = query(
        collection(db, path),
        where('ownerId', '==', uid),
        limit(100)
      );
      const snap = await getDocs(q);
      return {
        ok: true,
        storageMode: this.mode,
        data: snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              ownerId: String(data.ownerId ?? ''),
              offerId: String(data.offerId ?? ''),
              categorySlug: String(data.categorySlug ?? ''),
              sourcePath: String(data.sourcePath ?? ''),
              isDemoSeed: Boolean(data.isDemoSeed),
              createdAt: data.createdAt ? formatIsoDateOrTimestamp(data.createdAt) : '',
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }

  async listConversions(ownerId?: string) {
    const res = await this.listScopedCollection<ConversionDoc>(
      FIRESTORE_COLLECTIONS.conversions,
      ownerId,
      (id, data) => {
        const rawStatus = data.status;
        const status: ConversionDoc['status'] =
          rawStatus === 'Approved' || rawStatus === 'Pending' || rawStatus === 'Declined'
            ? rawStatus
            : 'Pending';
        const rawEventDate = data.eventDate;
        const eventDate =
          typeof rawEventDate === 'string' && rawEventDate.trim().length >= 10
            ? rawEventDate.trim().slice(0, 10)
            : rawEventDate
            ? formatIsoDateOrTimestamp(rawEventDate)
            : '';

        return {
          id,
          ownerId: String(data.ownerId ?? ''),
          offerId: String(data.offerId ?? ''),
          offerName: String(data.offerName ?? ''),
          category: String(data.category ?? ''),
          status,
          eventDate,
          isDemoSeed: Boolean(data.isDemoSeed),
          updatedAt: data.updatedAt ? formatIsoDateOrTimestamp(data.updatedAt) : '',
        };
      }
    );
    if (res.ok && res.data) {
      res.data.sort((a, b) => b.eventDate.localeCompare(a.eventDate));
    }
    return res;
  }

  async listCommissions(ownerId?: string) {
    const res = await this.listScopedCollection<CommissionDoc>(
      FIRESTORE_COLLECTIONS.commissions,
      ownerId,
      (id, data) => {
        const rawPayout = data.payoutStatus;
        const payoutStatus: CommissionDoc['payoutStatus'] =
          rawPayout === 'Pending' ||
          rawPayout === 'Paid' ||
          rawPayout === 'Reversed' ||
          rawPayout === 'Demo'
            ? rawPayout
            : 'Pending';
        const parsedAmount = Number(data.amountCents ?? 0);

        return {
          id,
          ownerId: String(data.ownerId ?? ''),
          conversionId: String(data.conversionId ?? ''),
          amountCents: Number.isFinite(parsedAmount) ? Math.max(0, Math.round(parsedAmount)) : 0,
          currency: 'USD',
          payoutStatus,
          periodLabel: String(data.periodLabel ?? ''),
          isDemoSeed: Boolean(data.isDemoSeed),
          updatedAt: data.updatedAt ? formatIsoDateOrTimestamp(data.updatedAt) : '',
        };
      }
    );
    if (res.ok && res.data) {
      res.data.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    return res;
  }

  async getSettings(ownerId?: string): Promise<DatabaseOperationResult<WorkspaceSettingDoc>> {
    const result = await this.listScopedCollection<WorkspaceSettingDoc>(
      FIRESTORE_COLLECTIONS.settings,
      ownerId,
      (id, data) => ({
        id,
        ownerId: String(data.ownerId ?? ''),
        publicDemoNoticeEnabled: Boolean(data.publicDemoNoticeEnabled ?? true),
        autoPublishOffersEnabled: false,
        defaultCountry: String(data.defaultCountry ?? 'United States'),
        updatedAt: formatIsoDateOrTimestamp(data.updatedAt),
      })
    );
    const first = result.data?.[0];
    return {
      ok: true,
      storageMode: this.mode,
      data: first ?? { ...getDemoSettings(), ownerId: ownerId || '' },
    };
  }

  async saveSettings(
    settings: Omit<WorkspaceSettingDoc, 'updatedAt'>
  ): Promise<DatabaseOperationResult<WorkspaceSettingDoc>> {
    const path = `${FIRESTORE_COLLECTIONS.settings}/${settings.id}`;
    try {
      const { db, uid } = this.requireContext(settings.ownerId);
      if (!isValidFirestoreId(settings.id)) {
        return { ok: false, storageMode: this.mode, error: 'Invalid settings identifier.' };
      }
      await setDoc(doc(db, FIRESTORE_COLLECTIONS.settings, settings.id), {
        ownerId: uid,
        publicDemoNoticeEnabled: Boolean(settings.publicDemoNoticeEnabled),
        autoPublishOffersEnabled: false,
        defaultCountry: settings.defaultCountry.trim().slice(0, 64) || 'United States',
        updatedAt: serverTimestamp(),
      });
      return {
        ok: true,
        storageMode: this.mode,
        data: {
          ...settings,
          ownerId: uid,
          autoPublishOffersEnabled: false,
          updatedAt: new Date().toISOString().slice(0, 10),
        },
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
}
