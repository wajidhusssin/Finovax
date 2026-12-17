import {
  User,
  browserLocalPersistence,
  browserSessionPersistence,
  getIdToken,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { DemoOwnerSession } from '../types/dashboard';
import { FIRESTORE_COLLECTIONS } from './database/collections';
import { formatFirestoreUserError, getFirebaseInstances } from './firebase/firebaseClient';
import { getFirebaseConfigStatus } from './firebase/firebaseConfig';

export const AUTHORIZED_OWNER_EMAIL = 'wajid12.iub@gmail.com';
export const AUTHORIZED_OWNER_UID = 'jjSzcoeDcNhewUk5NgL5IyGqU4T2';

export interface EmailVerificationPendingState {
  email: string;
  uid: string;
  emailVerified: false;
  message: string;
}

export interface AuthResult {
  ok: boolean;
  session?: DemoOwnerSession;
  error?: string;
  verificationPending?: EmailVerificationPendingState;
  verificationMessage?: string;
}

export interface VerificationEmailResult {
  ok: boolean;
  alreadyVerified?: boolean;
  message: string;
}

export interface AuthConfigurationStatus {
  mode: 'demo-prototype' | 'firebase-auth';
  serverAuthConnected: boolean;
  firebaseConfigured: boolean;
  demoModeAllowed: boolean;
  providerLabel: string;
  setupInstructions: string;
}

export function isProductionEnvironment(): boolean {
  const viteProd =
    typeof import.meta !== 'undefined' &&
    Boolean((import.meta as { env?: { PROD?: boolean } }).env?.PROD);
  const nodeEnv = (
    globalThis as { process?: { env?: Record<string, string | undefined> } }
  ).process?.env?.NODE_ENV;
  return viteProd || nodeEnv === 'production';
}

export function isDemoModeAllowed(): boolean {
  return !isProductionEnvironment() && !getFirebaseConfigStatus().configured;
}

export function getAuthConfigurationStatus(): AuthConfigurationStatus {
  const firebaseStatus = getFirebaseConfigStatus();

  if (firebaseStatus.configured) {
    return {
      mode: 'firebase-auth',
      serverAuthConnected: true,
      firebaseConfigured: true,
      demoModeAllowed: false,
      providerLabel: 'Secure Owner Authentication',
      setupInstructions:
        'Sign in with your authorized owner credentials.',
    };
  }

  if (isProductionEnvironment()) {
    return {
      mode: 'firebase-auth',
      serverAuthConnected: false,
      firebaseConfigured: false,
      demoModeAllowed: false,
      providerLabel: 'Firebase Authentication Configuration Required',
      setupInstructions:
        'Production access requires configured Firebase Authentication credentials. Demo Mode is disabled in production.',
    };
  }

  return {
    mode: 'demo-prototype',
    serverAuthConnected: false,
    firebaseConfigured: false,
    demoModeAllowed: true,
    providerLabel: 'Local In-Memory Demo Session (Development Only)',
    setupInstructions:
      'Firebase credentials are not configured in this local environment. Demo login stores state in memory only and is automatically disabled in production.',
  };
}

function userToOwnerSession(user: User): DemoOwnerSession {
  const email = user.email || AUTHORIZED_OWNER_EMAIL;
  return {
    uid: user.uid,
    email,
    displayName: user.displayName || email.split('@')[0] || 'Owner',
    role: 'Owner (Firebase Auth)',
    authMode: 'firebase',
    emailVerified: user.emailVerified,
    signedInAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

export function formatFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';

  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Invalid owner email or password. Double-check your credentials and try again.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many authentication attempts. Please wait a few minutes before trying again.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is disabled for this project. Enable it in Firebase Console.';
  }
  if (code === 'auth/user-disabled') {
    return 'This account is currently disabled. Contact the workspace administrator.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while contacting authentication services. Check your connection and try again.';
  }
  return 'Authentication request failed. Verify your credentials and try again.';
}

/**
 * Refreshes the Firebase Auth user profile and forces a fresh ID token so
 * user.emailVerified reflects the latest server state.
 */
export async function refreshFirebaseUserState(user: User): Promise<boolean> {
  await reload(user);
  await getIdToken(user, true);
  return user.emailVerified;
}

function isMatchingOwnerIdentity(user: User): boolean {
  const normalizedEmail = (user.email || '').trim().toLowerCase();
  return user.uid === AUTHORIZED_OWNER_UID && normalizedEmail === AUTHORIZED_OWNER_EMAIL;
}

/**
 * Enforces strict owner-only access:
 * 1. Exact Firebase UID & email match
 * 2. Refreshed verified email flag required by firestore.rules
 * 3. Active admins/{uid} allowlist document in Firestore
 */
export async function verifyOwnerAccess(
  user: User
): Promise<{ authorized: boolean; emailNotVerified?: boolean; error?: string }> {
  const instances = getFirebaseInstances();
  if (!instances) {
    return { authorized: false, error: 'Firebase is not configured.' };
  }

  if (!isMatchingOwnerIdentity(user)) {
    return {
      authorized: false,
      error:
        'Access denied: this private dashboard is restricted strictly to the authorized owner account.',
    };
  }

  if (!user.emailVerified) {
    return {
      authorized: false,
      emailNotVerified: true,
      error: 'Your owner email address is not verified yet. Please verify your email before accessing the dashboard.',
    };
  }

  try {
    const adminDoc = await getDoc(doc(instances.db, FIRESTORE_COLLECTIONS.admins, user.uid));
    if (!adminDoc.exists()) {
      return {
        authorized: false,
        error: 'Access denied: owner authorization record is missing or incomplete.',
      };
    }

    const adminData = adminDoc.data() as Record<string, unknown> | undefined;
    if (adminData?.role !== undefined && adminData.role !== 'owner') {
      return {
        authorized: false,
        error: 'Access denied: this account does not hold owner permissions.',
      };
    }

    return { authorized: true };
  } catch (error) {
    return {
      authorized: false,
      error: formatFirestoreUserError(error),
    };
  }
}

export async function signInOwnerWithFirebaseEmail(
  email: string,
  password: string,
  rememberMe = false
): Promise<AuthResult> {
  const instances = getFirebaseInstances();
  if (!instances) {
    return {
      ok: false,
      error: 'Firebase Authentication is not configured yet.',
    };
  }

  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return {
      ok: false,
      error: 'Please enter a valid owner email address.',
    };
  }

  if (!password || password.length < 6) {
    return {
      ok: false,
      error: 'Please enter your owner password (at least 6 characters).',
    };
  }

  if (cleanEmail !== AUTHORIZED_OWNER_EMAIL) {
    return {
      ok: false,
      error:
        'Access denied: only the authorized owner account can sign in to this private dashboard.',
    };
  }

  try {
    await setPersistence(
      instances.auth,
      rememberMe ? browserLocalPersistence : browserSessionPersistence
    );
    const cred = await signInWithEmailAndPassword(instances.auth, cleanEmail, password);
    await refreshFirebaseUserState(cred.user);

    if (!isMatchingOwnerIdentity(cred.user)) {
      await signOut(instances.auth);
      return {
        ok: false,
        error:
          'Access denied: this private dashboard is restricted strictly to the authorized owner account.',
      };
    }

    if (!cred.user.emailVerified) {
      // Keep the owner signed in only at the login verification panel so sendEmailVerification()
      // and verification checks can run cleanly while the dashboard stays locked.
      return {
        ok: false,
        verificationPending: {
          email: cred.user.email || cleanEmail,
          uid: cred.user.uid,
          emailVerified: false,
          message:
            'Your email address has not been verified yet. Confirm your email link, then refresh your verification status to unlock the Owner Dashboard.',
        },
      };
    }

    const access = await verifyOwnerAccess(cred.user);
    if (!access.authorized) {
      await signOut(instances.auth);
      return { ok: false, error: access.error };
    }

    return {
      ok: true,
      session: userToOwnerSession(cred.user),
      verificationMessage: 'Owner account verified.',
    };
  } catch (error) {
    return { ok: false, error: formatFirebaseAuthError(error) };
  }
}

export async function sendOwnerVerificationEmail(): Promise<VerificationEmailResult> {
  const instances = getFirebaseInstances();
  const currentUser = instances?.auth.currentUser;

  if (!instances || !currentUser) {
    return {
      ok: false,
      message: 'Sign in with your owner email and password first before requesting a verification email.',
    };
  }

  if (!isMatchingOwnerIdentity(currentUser)) {
    await signOut(instances.auth);
    return {
      ok: false,
      message: 'Access denied: verification emails can only be sent for the authorized owner account.',
    };
  }

  try {
    const verified = await refreshFirebaseUserState(currentUser);
    if (verified) {
      return {
        ok: true,
        alreadyVerified: true,
        message: `Your email (${currentUser.email}) is already verified (emailVerified: true). Click Refresh Verification Status to continue.`,
      };
    }

    await sendEmailVerification(currentUser);
    return {
      ok: true,
      alreadyVerified: false,
      message: `Verification email sent to ${currentUser.email}. Open your inbox (and spam folder), click the verification link, then click "Refresh Verification Status".`,
    };
  } catch (error) {
    return {
      ok: false,
      message: formatFirebaseAuthError(error),
    };
  }
}

export async function refreshSignedInOwnerVerification(): Promise<AuthResult> {
  const instances = getFirebaseInstances();
  const currentUser = instances?.auth.currentUser;

  if (!instances || !currentUser) {
    return {
      ok: false,
      error: 'No active Firebase sign-in found. Please sign in with your owner email and password.',
    };
  }

  try {
    await refreshFirebaseUserState(currentUser);

    if (!isMatchingOwnerIdentity(currentUser)) {
      await signOut(instances.auth);
      return {
        ok: false,
        error:
          'Access denied: this private dashboard is restricted strictly to the authorized owner account.',
      };
    }

    if (!currentUser.emailVerified) {
      return {
        ok: false,
        verificationPending: {
          email: currentUser.email || AUTHORIZED_OWNER_EMAIL,
          uid: currentUser.uid,
          emailVerified: false,
          message:
            'Your email address is still pending verification. Click the verification link in your inbox, then refresh your status.',
        },
      };
    }

    const access = await verifyOwnerAccess(currentUser);
    if (!access.authorized) {
      return {
        ok: false,
        error: access.error,
        verificationMessage: 'Email verified, but owner authorization could not be confirmed.',
      };
    }

    return {
      ok: true,
      session: userToOwnerSession(currentUser),
      verificationMessage: 'Owner account verified.',
    };
  } catch (error) {
    return {
      ok: false,
      error: formatFirebaseAuthError(error),
    };
  }
}

export async function sendOwnerPasswordReset(
  email: string
): Promise<{ ok: boolean; message: string }> {
  const instances = getFirebaseInstances();
  if (!instances) {
    return {
      ok: false,
      message: isProductionEnvironment()
        ? 'Firebase Authentication is required in production before password reset links can be issued.'
        : 'Password reset emails are available once Firebase Authentication is configured.',
    };
  }

  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return {
      ok: false,
      message: 'Please enter a valid email address before requesting a reset link.',
    };
  }

  if (cleanEmail !== AUTHORIZED_OWNER_EMAIL) {
    return {
      ok: false,
      message:
        'Unable to issue a password reset link. Verify that you entered the authorized owner email address.',
    };
  }

  try {
    await sendPasswordResetEmail(instances.auth, cleanEmail);
    return {
      ok: true,
      message:
        'If this address is authorized, a password reset link has been sent. Check your inbox and spam folder, then return here to sign in.',
    };
  } catch (error) {
    return {
      ok: false,
      message: formatFirebaseAuthError(error),
    };
  }
}

export async function signOutOwnerSession(): Promise<void> {
  const instances = getFirebaseInstances();
  if (!instances) return;
  try {
    await signOut(instances.auth);
  } catch {
    // Ignore sign-out errors if session already cleared
  }
}

export function subscribeToOwnerAuth(
  onSessionChange: (session: DemoOwnerSession | null) => void,
  onAuthRejected?: (reason: string) => void,
  onVerificationPending?: (pending: EmailVerificationPendingState | null) => void
): () => void {
  const instances = getFirebaseInstances();
  if (!instances) {
    return () => {};
  }

  return onAuthStateChanged(instances.auth, async (user) => {
    if (!user) {
      onVerificationPending?.(null);
      onSessionChange(null);
      return;
    }

    try {
      await refreshFirebaseUserState(user);
    } catch {
      // Fall back to current cached user flags if offline during refresh
    }

    if (!isMatchingOwnerIdentity(user)) {
      await signOut(instances.auth);
      onVerificationPending?.(null);
      onSessionChange(null);
      onAuthRejected?.(
        'Access denied: this private dashboard is restricted strictly to the authorized owner account.'
      );
      return;
    }

    if (!user.emailVerified) {
      onSessionChange(null);
      onVerificationPending?.({
        email: user.email || AUTHORIZED_OWNER_EMAIL,
        uid: user.uid,
        emailVerified: false,
        message:
          'Your owner email is pending verification. Verify your email address, then click Refresh Verification Status to continue.',
      });
      return;
    }

    onVerificationPending?.(null);
    const access = await verifyOwnerAccess(user);
    if (!access.authorized) {
      await signOut(instances.auth);
      onSessionChange(null);
      if (access.error) {
        onAuthRejected?.(access.error);
      }
      return;
    }

    onSessionChange(userToOwnerSession(user));
  });
}

/**
 * Validates login fields and creates an isolated in-memory demo session ONLY in non-production
 * when Firebase is unconfigured. Never permitted in production or when Firebase Auth is configured.
 */
export function signInWithDemoCredentials(email: string, password: string): AuthResult {
  if (getFirebaseConfigStatus().configured || isProductionEnvironment()) {
    return {
      ok: false,
      error:
        'Demo Mode is disabled in production and whenever Firebase Authentication is active. Sign in with your authorized owner email and password.',
    };
  }

  const cleanEmail = email.trim().toLowerCase();
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);

  if (!validEmail) {
    return {
      ok: false,
      error: 'Please enter a valid owner email address.',
    };
  }

  if (password.trim().length < 6) {
    return {
      ok: false,
      error: 'Please enter a password of at least 6 characters for this demo login.',
    };
  }

  return {
    ok: true,
    session: {
      email: cleanEmail,
      displayName: cleanEmail.split('@')[0] || 'Owner',
      role: 'Owner (Demo Mode)',
      authMode: 'demo-local',
      signedInAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  };
}

export function createQuickDemoSession(): AuthResult {
  if (getFirebaseConfigStatus().configured || isProductionEnvironment()) {
    return {
      ok: false,
      error:
        'Demo Mode is disabled in production and whenever Firebase Authentication is active. Sign in with your authorized owner email and password.',
    };
  }

  return {
    ok: true,
    session: {
      email: 'owner.demo@affiliateincomeautopilot.example',
      displayName: 'Demo Owner',
      role: 'Owner (Demo Mode)',
      authMode: 'demo-local',
      signedInAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  };
}
