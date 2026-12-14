import {
  FirebaseConfigStatus,
  getFirebaseConfigStatus,
} from '../firebase/firebaseConfig';
import {
  CollectionBlueprintSummary,
  PERSISTENT_COLLECTION_BLUEPRINTS,
} from './collections';
import {
  FirestoreNetworkRepository,
  LocalDemoNetworkRepository,
  NetworkRepository,
} from './networkRepository';
import {
  FirestoreOfferRepository,
  LocalDemoOfferRepository,
  OfferRepository,
} from './offerRepository';
import {
  FirestoreWorkspaceRepositories,
  LocalDemoWorkspaceRepositories,
  WorkspaceRepositories,
} from './workspaceRepositories';

export type DatabaseDriverMode = 'firestore-live' | 'demo-local';

export interface DatabaseRuntimeStatus {
  mode: DatabaseDriverMode;
  firebaseStatus: FirebaseConfigStatus;
  canPersistToCloud: boolean;
  statusTitle: string;
  statusMessage: string;
  collections: CollectionBlueprintSummary[];
}

const localOfferRepo = new LocalDemoOfferRepository();
const firestoreOfferRepo = new FirestoreOfferRepository();

const localNetworkRepo = new LocalDemoNetworkRepository();
const firestoreNetworkRepo = new FirestoreNetworkRepository();

const localWorkspaceRepos = new LocalDemoWorkspaceRepositories();
const firestoreWorkspaceRepos = new FirestoreWorkspaceRepositories();

export function getDatabaseRuntimeStatus(
  sessionAuthMode: 'demo-local' | 'firebase' = 'demo-local'
): DatabaseRuntimeStatus {
  const firebaseStatus = getFirebaseConfigStatus();

  if (firebaseStatus.configured && sessionAuthMode === 'firebase') {
    return {
      mode: 'firestore-live',
      firebaseStatus,
      canPersistToCloud: true,
      statusTitle: 'Firebase Firestore Connected (Owner Session)',
      statusMessage: `Connected to project "${firebaseStatus.projectId}" (${firebaseStatus.databaseId}). Real offer mutations write directly to Firestore under owner-only security rules.`,
      collections: PERSISTENT_COLLECTION_BLUEPRINTS,
    };
  }

  if (firebaseStatus.configured && sessionAuthMode !== 'firebase') {
    return {
      mode: 'demo-local',
      firebaseStatus,
      canPersistToCloud: false,
      statusTitle: 'Firebase Configured · Demo Session Active',
      statusMessage:
        'Firebase credentials are present, but you are signed in with local Demo Mode. Sign in with Firebase Authentication to read and write permanent Firestore collections.',
      collections: PERSISTENT_COLLECTION_BLUEPRINTS,
    };
  }

  return {
    mode: 'demo-local',
    firebaseStatus,
    canPersistToCloud: false,
    statusTitle: 'Demo Mode Active · Firebase Credentials Not Configured',
    statusMessage: firebaseStatus.setupMessage,
    collections: PERSISTENT_COLLECTION_BLUEPRINTS,
  };
}

export function getOfferRepository(
  sessionAuthMode: 'demo-local' | 'firebase' = 'demo-local'
): OfferRepository {
  const firebaseStatus = getFirebaseConfigStatus();
  if (firebaseStatus.configured && sessionAuthMode === 'firebase') {
    return firestoreOfferRepo;
  }
  return localOfferRepo;
}

export function getNetworkRepository(
  sessionAuthMode: 'demo-local' | 'firebase' = 'demo-local'
): NetworkRepository {
  const firebaseStatus = getFirebaseConfigStatus();
  if (firebaseStatus.configured && sessionAuthMode === 'firebase') {
    return firestoreNetworkRepo;
  }
  return localNetworkRepo;
}

export function getWorkspaceRepositories(
  sessionAuthMode: 'demo-local' | 'firebase' = 'demo-local'
): WorkspaceRepositories {
  const firebaseStatus = getFirebaseConfigStatus();
  if (firebaseStatus.configured && sessionAuthMode === 'firebase') {
    return firestoreWorkspaceRepos;
  }
  return localWorkspaceRepos;
}
