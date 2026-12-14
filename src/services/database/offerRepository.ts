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
import { ManagedOffer, OfferStatus } from '../../types/dashboard';
import {
  OperationType,
  getFirebaseInstances,
  handleFirestoreError,
} from '../firebase/firebaseClient';
import {
  loadManagedOffers,
  resetManagedOffers,
  saveManagedOffers,
} from '../storageService';
import {
  DatabaseOperationResult,
  FIRESTORE_COLLECTIONS,
  OfferMutationInput,
  isGenuinePublicOffer,
  isValidFirestoreId,
  normalizeManagedOfferFromDoc,
  validateAndSanitizeOfferInput,
} from './collections';

export interface OfferRepository {
  readonly mode: 'demo-local' | 'firestore';
  listOffers(ownerId?: string): Promise<DatabaseOperationResult<ManagedOffer[]>>;
  createOffer(
    input: OfferMutationInput,
    ownerId?: string
  ): Promise<DatabaseOperationResult<ManagedOffer>>;
  updateOffer(
    id: string,
    input: OfferMutationInput,
    ownerId?: string
  ): Promise<DatabaseOperationResult<ManagedOffer>>;
  toggleOfferStatus(
    offer: ManagedOffer,
    ownerId?: string
  ): Promise<DatabaseOperationResult<ManagedOffer>>;
  deleteOffer(id: string, ownerId?: string): Promise<DatabaseOperationResult<void>>;
  resetDemoSeed(): Promise<DatabaseOperationResult<ManagedOffer[]>>;
}

/**
 * Local browser storage repository used strictly in Demo Mode when Firebase is not configured.
 */
export class LocalDemoOfferRepository implements OfferRepository {
  readonly mode = 'demo-local' as const;

  async listOffers(): Promise<DatabaseOperationResult<ManagedOffer[]>> {
    return {
      ok: true,
      data: loadManagedOffers(),
      storageMode: this.mode,
    };
  }

  async createOffer(input: OfferMutationInput): Promise<DatabaseOperationResult<ManagedOffer>> {
    const validated = validateAndSanitizeOfferInput(input);
    if (!validated.ok) {
      return { ok: false, error: validated.error, storageMode: this.mode };
    }

    const current = loadManagedOffers();
    const created: ManagedOffer = {
      id: `offer-${Date.now()}`,
      providerName: validated.sanitized.providerName,
      productName: validated.sanitized.productName,
      categorySlug: validated.sanitized.categorySlug,
      affiliateUrl: validated.sanitized.affiliateUrl,
      commissionType: validated.sanitized.commissionType,
      commissionAmount: validated.sanitized.commissionAmount,
      country: validated.sanitized.country,
      approvalStatus: validated.sanitized.approvalStatus,
      status: validated.sanitized.status,
      notes: validated.sanitized.notes,
      isDemoSeed: false,
      updatedAt: new Date().toISOString().slice(0, 10),
    };

    saveManagedOffers([created, ...current]);
    return { ok: true, data: created, storageMode: this.mode };
  }

  async updateOffer(
    id: string,
    input: OfferMutationInput
  ): Promise<DatabaseOperationResult<ManagedOffer>> {
    const validated = validateAndSanitizeOfferInput(input);
    if (!validated.ok) {
      return { ok: false, error: validated.error, storageMode: this.mode };
    }

    const current = loadManagedOffers();
    const existing = current.find((item) => item.id === id);
    if (!existing) {
      return { ok: false, error: 'Offer not found in local storage.', storageMode: this.mode };
    }

    const updated: ManagedOffer = {
      ...existing,
      providerName: validated.sanitized.providerName,
      productName: validated.sanitized.productName,
      categorySlug: validated.sanitized.categorySlug,
      affiliateUrl: validated.sanitized.affiliateUrl,
      commissionType: validated.sanitized.commissionType,
      commissionAmount: validated.sanitized.commissionAmount,
      country: validated.sanitized.country,
      approvalStatus: validated.sanitized.approvalStatus,
      status: validated.sanitized.status,
      notes: validated.sanitized.notes,
      updatedAt: new Date().toISOString().slice(0, 10),
    };

    saveManagedOffers(current.map((item) => (item.id === id ? updated : item)));
    return { ok: true, data: updated, storageMode: this.mode };
  }

  async toggleOfferStatus(offer: ManagedOffer): Promise<DatabaseOperationResult<ManagedOffer>> {
    const nextStatus: OfferStatus = offer.status === 'Active' ? 'Inactive' : 'Active';
    const current = loadManagedOffers();
    const updated: ManagedOffer = {
      ...offer,
      status: nextStatus,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    saveManagedOffers(current.map((item) => (item.id === offer.id ? updated : item)));
    return { ok: true, data: updated, storageMode: this.mode };
  }

  async deleteOffer(id: string): Promise<DatabaseOperationResult<void>> {
    const current = loadManagedOffers();
    saveManagedOffers(current.filter((item) => item.id !== id));
    return { ok: true, storageMode: this.mode };
  }

  async resetDemoSeed(): Promise<DatabaseOperationResult<ManagedOffer[]>> {
    return {
      ok: true,
      data: resetManagedOffers(),
      storageMode: this.mode,
    };
  }
}

/**
 * Permanent Firestore repository prepared for Stage 4 cloud persistence.
 * Never fakes operations when Firebase is unconfigured or unauthenticated.
 */
export class FirestoreOfferRepository implements OfferRepository {
  readonly mode = 'firestore' as const;
  private readonly collectionPath = FIRESTORE_COLLECTIONS.affiliateOffers;

  private requireContext(ownerId?: string) {
    const instances = getFirebaseInstances();
    if (!instances) {
      throw new Error('Firebase is not configured.');
    }
    const uid = ownerId || instances.auth.currentUser?.uid;
    if (!uid || !isValidFirestoreId(uid)) {
      throw new Error('Authenticated owner session is required for Firestore access.');
    }
    return { db: instances.db, uid };
  }

  async listOffers(ownerId?: string): Promise<DatabaseOperationResult<ManagedOffer[]>> {
    try {
      const { db, uid } = this.requireContext(ownerId);
      const q = query(
        collection(db, this.collectionPath),
        where('ownerId', '==', uid),
        limit(100)
      );
      const snapshot = await getDocs(q);
      const offers = snapshot.docs
        .map((d) => normalizeManagedOfferFromDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return { ok: true, data: offers, storageMode: this.mode };
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, this.collectionPath);
    }
  }

  async createOffer(
    input: OfferMutationInput,
    ownerId?: string
  ): Promise<DatabaseOperationResult<ManagedOffer>> {
    const validated = validateAndSanitizeOfferInput(input);
    if (!validated.ok) {
      return { ok: false, error: validated.error, storageMode: this.mode };
    }

    const offerId = `offer-${Date.now()}`;
    const docPath = `${this.collectionPath}/${offerId}`;

    try {
      const { db, uid } = this.requireContext(ownerId);
      await setDoc(doc(db, this.collectionPath, offerId), {
        ownerId: uid,
        providerName: validated.sanitized.providerName,
        productName: validated.sanitized.productName,
        categorySlug: validated.sanitized.categorySlug,
        affiliateUrl: validated.sanitized.affiliateUrl,
        commissionType: validated.sanitized.commissionType,
        commissionAmount: validated.sanitized.commissionAmount,
        country: validated.sanitized.country,
        approvalStatus: validated.sanitized.approvalStatus,
        status: validated.sanitized.status,
        notes: validated.sanitized.notes,
        isDemoSeed: false,
        publishToPublicSite: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const created: ManagedOffer = {
        id: offerId,
        providerName: validated.sanitized.providerName,
        productName: validated.sanitized.productName,
        categorySlug: validated.sanitized.categorySlug,
        affiliateUrl: validated.sanitized.affiliateUrl,
        commissionType: validated.sanitized.commissionType,
        commissionAmount: validated.sanitized.commissionAmount,
        country: validated.sanitized.country,
        approvalStatus: validated.sanitized.approvalStatus,
        status: validated.sanitized.status,
        notes: validated.sanitized.notes,
        isDemoSeed: false,
        updatedAt: new Date().toISOString().slice(0, 10),
      };

      return { ok: true, data: created, storageMode: this.mode };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  }

  async updateOffer(
    id: string,
    input: OfferMutationInput,
    ownerId?: string
  ): Promise<DatabaseOperationResult<ManagedOffer>> {
    if (!isValidFirestoreId(id)) {
      return { ok: false, error: 'Invalid offer identifier.', storageMode: this.mode };
    }

    const validated = validateAndSanitizeOfferInput(input);
    if (!validated.ok) {
      return { ok: false, error: validated.error, storageMode: this.mode };
    }

    const docPath = `${this.collectionPath}/${id}`;

    try {
      const { db } = this.requireContext(ownerId);
      await updateDoc(doc(db, this.collectionPath, id), {
        providerName: validated.sanitized.providerName,
        productName: validated.sanitized.productName,
        categorySlug: validated.sanitized.categorySlug,
        affiliateUrl: validated.sanitized.affiliateUrl,
        commissionType: validated.sanitized.commissionType,
        commissionAmount: validated.sanitized.commissionAmount,
        country: validated.sanitized.country,
        approvalStatus: validated.sanitized.approvalStatus,
        status: validated.sanitized.status,
        notes: validated.sanitized.notes,
        publishToPublicSite: false,
        updatedAt: serverTimestamp(),
      });

      const updated: ManagedOffer = {
        id,
        providerName: validated.sanitized.providerName,
        productName: validated.sanitized.productName,
        categorySlug: validated.sanitized.categorySlug,
        affiliateUrl: validated.sanitized.affiliateUrl,
        commissionType: validated.sanitized.commissionType,
        commissionAmount: validated.sanitized.commissionAmount,
        country: validated.sanitized.country,
        approvalStatus: validated.sanitized.approvalStatus,
        status: validated.sanitized.status,
        notes: validated.sanitized.notes,
        isDemoSeed: Boolean(validated.sanitized.isDemoSeed),
        updatedAt: new Date().toISOString().slice(0, 10),
      };

      return { ok: true, data: updated, storageMode: this.mode };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  }

  async toggleOfferStatus(
    offer: ManagedOffer,
    ownerId?: string
  ): Promise<DatabaseOperationResult<ManagedOffer>> {
    if (!isValidFirestoreId(offer.id)) {
      return { ok: false, error: 'Invalid offer identifier.', storageMode: this.mode };
    }

    const nextStatus: OfferStatus = offer.status === 'Active' ? 'Inactive' : 'Active';
    const docPath = `${this.collectionPath}/${offer.id}`;

    try {
      const { db } = this.requireContext(ownerId);
      await updateDoc(doc(db, this.collectionPath, offer.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      return {
        ok: true,
        data: {
          ...offer,
          status: nextStatus,
          updatedAt: new Date().toISOString().slice(0, 10),
        },
        storageMode: this.mode,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  }

  async deleteOffer(id: string, ownerId?: string): Promise<DatabaseOperationResult<void>> {
    if (!isValidFirestoreId(id)) {
      return { ok: false, error: 'Invalid offer identifier.', storageMode: this.mode };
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

  async resetDemoSeed(): Promise<DatabaseOperationResult<ManagedOffer[]>> {
    return {
      ok: false,
      error:
        'Demo seed reset is only available in Demo Mode. Live Firestore records are protected from bulk overwrites.',
      storageMode: this.mode,
    };
  }
}

export type PublicOffersFetchStatus = 'loaded' | 'owner-gated' | 'unconfigured' | 'error';

export interface PublicOffersResult {
  offers: ManagedOffer[];
  status: PublicOffersFetchStatus;
}

/**
 * Reads genuine, active, approved offers from the existing Firestore `affiliateOffers` collection.
 * Respects existing firestore.rules where `affiliateOffers` listing requires an authenticated owner session,
 * returning an empty list gracefully when unauthenticated or unconfigured without throwing or falling back to mock offers.
 */
export async function listVerifiedPublicOffers(): Promise<PublicOffersResult> {
  const instances = getFirebaseInstances();
  if (!instances) {
    return { offers: [], status: 'unconfigured' };
  }

  const currentUser = instances.auth.currentUser;
  if (!currentUser || !isValidFirestoreId(currentUser.uid)) {
    return { offers: [], status: 'owner-gated' };
  }

  try {
    const q = query(
      collection(instances.db, FIRESTORE_COLLECTIONS.affiliateOffers),
      where('ownerId', '==', currentUser.uid),
      limit(100)
    );
    const snapshot = await getDocs(q);
    const verifiedOffers = snapshot.docs
      .map((d) => normalizeManagedOfferFromDoc(d.id, d.data() as Record<string, unknown>))
      .filter(isGenuinePublicOffer)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    return { offers: verifiedOffers, status: 'loaded' };
  } catch {
    return { offers: [], status: 'error' };
  }
}
