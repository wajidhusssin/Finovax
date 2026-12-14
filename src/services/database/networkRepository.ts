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
  ManagedAffiliateNetwork,
  NetworkApplicationStatus,
} from '../../types/dashboard';
import {
  OperationType,
  getFirebaseInstances,
  handleFirestoreError,
} from '../firebase/firebaseClient';
import {
  loadManagedNetworks,
  resetManagedNetworks,
  saveManagedNetworks,
} from '../storageService';
import {
  DatabaseOperationResult,
  FIRESTORE_COLLECTIONS,
  NetworkMutationInput,
  isValidFirestoreId,
  normalizeManagedNetworkFromDoc,
  validateAndSanitizeNetworkInput,
} from './collections';

export interface NetworkRepository {
  readonly mode: 'demo-local' | 'firestore';
  listNetworks(ownerId?: string): Promise<DatabaseOperationResult<ManagedAffiliateNetwork[]>>;
  createNetwork(
    input: NetworkMutationInput,
    ownerId?: string
  ): Promise<DatabaseOperationResult<ManagedAffiliateNetwork>>;
  updateNetwork(
    id: string,
    input: NetworkMutationInput,
    ownerId?: string
  ): Promise<DatabaseOperationResult<ManagedAffiliateNetwork>>;
  setNetworkApplicationStatus(
    network: ManagedAffiliateNetwork,
    nextStatus: NetworkApplicationStatus,
    ownerId?: string
  ): Promise<DatabaseOperationResult<ManagedAffiliateNetwork>>;
  deleteNetwork(id: string, ownerId?: string): Promise<DatabaseOperationResult<void>>;
  resetDemoSeed(): Promise<DatabaseOperationResult<ManagedAffiliateNetwork[]>>;
}

/**
 * Local browser storage repository used strictly in Demo Mode when Firebase is not active.
 */
export class LocalDemoNetworkRepository implements NetworkRepository {
  readonly mode = 'demo-local' as const;

  async listNetworks(): Promise<DatabaseOperationResult<ManagedAffiliateNetwork[]>> {
    return {
      ok: true,
      data: loadManagedNetworks(),
      storageMode: this.mode,
    };
  }

  async createNetwork(
    input: NetworkMutationInput
  ): Promise<DatabaseOperationResult<ManagedAffiliateNetwork>> {
    const validated = validateAndSanitizeNetworkInput({ ...input, isDemoSeed: false });
    if (!validated.ok) {
      return { ok: false, error: validated.error, storageMode: this.mode };
    }

    const current = loadManagedNetworks();
    const created: ManagedAffiliateNetwork = {
      id: `net-${Date.now()}`,
      name: validated.sanitized.name,
      officialWebsite: validated.sanitized.officialWebsite,
      dashboardUrl: validated.sanitized.dashboardUrl,
      supportedCategories: validated.sanitized.supportedCategories,
      country: validated.sanitized.country,
      applicationStatus: validated.sanitized.applicationStatus,
      trackingMethod: validated.sanitized.trackingMethod,
      notes: validated.sanitized.notes,
      isDemoSeed: false,
      updatedAt: new Date().toISOString().slice(0, 10),
    };

    saveManagedNetworks([created, ...current]);
    return { ok: true, data: created, storageMode: this.mode };
  }

  async updateNetwork(
    id: string,
    input: NetworkMutationInput
  ): Promise<DatabaseOperationResult<ManagedAffiliateNetwork>> {
    const current = loadManagedNetworks();
    const existing = current.find((item) => item.id === id);
    if (!existing) {
      return {
        ok: false,
        error: 'Affiliate network record not found in local storage.',
        storageMode: this.mode,
      };
    }

    const validated = validateAndSanitizeNetworkInput({
      ...input,
      isDemoSeed: existing.isDemoSeed,
    });
    if (!validated.ok) {
      return { ok: false, error: validated.error, storageMode: this.mode };
    }

    const updated: ManagedAffiliateNetwork = {
      ...existing,
      name: validated.sanitized.name,
      officialWebsite: validated.sanitized.officialWebsite,
      dashboardUrl: validated.sanitized.dashboardUrl,
      supportedCategories: validated.sanitized.supportedCategories,
      country: validated.sanitized.country,
      applicationStatus: validated.sanitized.applicationStatus,
      trackingMethod: validated.sanitized.trackingMethod,
      notes: validated.sanitized.notes,
      updatedAt: new Date().toISOString().slice(0, 10),
    };

    saveManagedNetworks(current.map((item) => (item.id === id ? updated : item)));
    return { ok: true, data: updated, storageMode: this.mode };
  }

  async setNetworkApplicationStatus(
    network: ManagedAffiliateNetwork,
    nextStatus: NetworkApplicationStatus
  ): Promise<DatabaseOperationResult<ManagedAffiliateNetwork>> {
    return this.updateNetwork(network.id, {
      name: network.name,
      officialWebsite: network.officialWebsite,
      dashboardUrl: network.dashboardUrl,
      supportedCategories: network.supportedCategories,
      country: network.country,
      applicationStatus: nextStatus,
      trackingMethod: network.trackingMethod,
      notes: network.notes,
      isDemoSeed: network.isDemoSeed,
    });
  }

  async deleteNetwork(id: string): Promise<DatabaseOperationResult<void>> {
    const current = loadManagedNetworks();
    saveManagedNetworks(current.filter((item) => item.id !== id));
    return { ok: true, storageMode: this.mode };
  }

  async resetDemoSeed(): Promise<DatabaseOperationResult<ManagedAffiliateNetwork[]>> {
    return {
      ok: true,
      data: resetManagedNetworks(),
      storageMode: this.mode,
    };
  }
}

/**
 * Permanent Firestore repository for the owner-only `affiliateNetworks` collection.
 * Uses the signed-in Firebase owner's UID as `ownerId` and conforms strictly to existing firestore.rules.
 */
export class FirestoreNetworkRepository implements NetworkRepository {
  readonly mode = 'firestore' as const;
  private readonly collectionPath = FIRESTORE_COLLECTIONS.affiliateNetworks;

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

  async listNetworks(
    ownerId?: string
  ): Promise<DatabaseOperationResult<ManagedAffiliateNetwork[]>> {
    try {
      const { db, uid } = this.requireContext(ownerId);
      const q = query(
        collection(db, this.collectionPath),
        where('ownerId', '==', uid),
        limit(100)
      );
      const snapshot = await getDocs(q);
      const networks = snapshot.docs
        .map((d) => normalizeManagedNetworkFromDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return { ok: true, data: networks, storageMode: this.mode };
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, this.collectionPath);
    }
  }

  async createNetwork(
    input: NetworkMutationInput,
    ownerId?: string
  ): Promise<DatabaseOperationResult<ManagedAffiliateNetwork>> {
    const validated = validateAndSanitizeNetworkInput({ ...input, isDemoSeed: false });
    if (!validated.ok) {
      return { ok: false, error: validated.error, storageMode: this.mode };
    }

    const networkId = `net-${Date.now()}`;
    const docPath = `${this.collectionPath}/${networkId}`;

    try {
      const { db, uid } = this.requireContext(ownerId);
      await setDoc(doc(db, this.collectionPath, networkId), {
        ownerId: uid,
        name: validated.encoded.name,
        verticals: validated.encoded.verticals,
        trackingProtocol: validated.encoded.trackingProtocol,
        status: validated.encoded.status,
        isDemoSeed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const created: ManagedAffiliateNetwork = {
        id: networkId,
        ownerId: uid,
        name: validated.sanitized.name,
        officialWebsite: validated.sanitized.officialWebsite,
        dashboardUrl: validated.sanitized.dashboardUrl,
        supportedCategories: validated.sanitized.supportedCategories,
        country: validated.sanitized.country,
        applicationStatus: validated.sanitized.applicationStatus,
        trackingMethod: validated.sanitized.trackingMethod,
        notes: validated.sanitized.notes,
        isDemoSeed: false,
        updatedAt: new Date().toISOString().slice(0, 10),
      };

      return { ok: true, data: created, storageMode: this.mode };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  }

  async updateNetwork(
    id: string,
    input: NetworkMutationInput,
    ownerId?: string
  ): Promise<DatabaseOperationResult<ManagedAffiliateNetwork>> {
    if (!isValidFirestoreId(id)) {
      return { ok: false, error: 'Invalid network identifier.', storageMode: this.mode };
    }

    const validated = validateAndSanitizeNetworkInput(input);
    if (!validated.ok) {
      return { ok: false, error: validated.error, storageMode: this.mode };
    }

    const docPath = `${this.collectionPath}/${id}`;

    try {
      const { db, uid } = this.requireContext(ownerId);
      // Update only keys permitted by existing firestore.rules match /affiliateNetworks/{networkId}
      await updateDoc(doc(db, this.collectionPath, id), {
        name: validated.encoded.name,
        verticals: validated.encoded.verticals,
        trackingProtocol: validated.encoded.trackingProtocol,
        status: validated.encoded.status,
        updatedAt: serverTimestamp(),
      });

      const updated: ManagedAffiliateNetwork = {
        id,
        ownerId: uid,
        name: validated.sanitized.name,
        officialWebsite: validated.sanitized.officialWebsite,
        dashboardUrl: validated.sanitized.dashboardUrl,
        supportedCategories: validated.sanitized.supportedCategories,
        country: validated.sanitized.country,
        applicationStatus: validated.sanitized.applicationStatus,
        trackingMethod: validated.sanitized.trackingMethod,
        notes: validated.sanitized.notes,
        isDemoSeed: Boolean(validated.sanitized.isDemoSeed),
        updatedAt: new Date().toISOString().slice(0, 10),
      };

      return { ok: true, data: updated, storageMode: this.mode };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  }

  async setNetworkApplicationStatus(
    network: ManagedAffiliateNetwork,
    nextStatus: NetworkApplicationStatus,
    ownerId?: string
  ): Promise<DatabaseOperationResult<ManagedAffiliateNetwork>> {
    return this.updateNetwork(
      network.id,
      {
        name: network.name,
        officialWebsite: network.officialWebsite,
        dashboardUrl: network.dashboardUrl,
        supportedCategories: network.supportedCategories,
        country: network.country,
        applicationStatus: nextStatus,
        trackingMethod: network.trackingMethod,
        notes: network.notes,
        isDemoSeed: network.isDemoSeed,
      },
      ownerId
    );
  }

  async deleteNetwork(id: string, ownerId?: string): Promise<DatabaseOperationResult<void>> {
    if (!isValidFirestoreId(id)) {
      return { ok: false, error: 'Invalid network identifier.', storageMode: this.mode };
    }

    const docPath = `${this.collectionPath}/${id}`;

    try {
      const { db } = this.requireContext(ownerId);
      await deleteDoc(doc(db, this.collectionPath, id));
      return { ok: true, storageMode: this.mode };
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, docPath);
    }
  }

  async resetDemoSeed(): Promise<DatabaseOperationResult<ManagedAffiliateNetwork[]>> {
    return {
      ok: false,
      error:
        'Demo seed reset is only available in Demo Mode. Live Firestore records are protected from bulk overwrites.',
      storageMode: this.mode,
    };
  }
}
