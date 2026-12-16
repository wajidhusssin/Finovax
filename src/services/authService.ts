import {
  User,
  getIdToken,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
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
  providerLabel: string;
  setupInstructions: string;
}

export function getAuthConfigurationStatus(): AuthConfigurationStatus {
  const firebaseStatus = getFirebaseConfigStatus();

  if (firebaseStatus.configured) {
    return {
      mode: 'firebase-auth',
      serverAuthConnected: true,
      firebaseConfigured: true,
      providerLabel: `Firebase Email/Password Auth (${firebaseStatus.projectId})`,
      setupInstructions:
        'Restricted strictly to the authorized owner account. Public registration and Demo Mode access are disabled.',
    };
  }

  return {
    mode: 'demo-prototype',
    serverAuthConnected: false,
    firebaseConfigured: false,
    providerLabel: 'Local In-Memory Demo Session (Firebase Auth Not Configured)',
    setupInstructions:
      'Firebase credentials are not configured yet. Demo login keeps sessions in browser memory only. Configure Firebase web credentials to enable owner-only Email/Password authentication.',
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
  const message = error instanceof Error ? error.message : String(error ?? '');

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
    return 'Too many requests sent to Firebase Auth. Please wait a few minutes before trying again.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is disabled in Firebase Console. Enable Email/Password under Authentication > Sign-in method.';
  }
  if (code === 'auth/user-disabled') {
    return 'This Firebase user account has been disabled in Firebase Authentication.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while contacting Firebase Authentication. Check your connection and try again.';
  }
  return message || 'Firebase authentication request failed.';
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
      error: `Email verification check: ${user.email || AUTHORIZED_OWNER_EMAIL} is NOT verified yet (user.emailVerified is false).`,
    };
  }

  try {
    const adminDoc = await getDoc(doc(instances.db, FIRESTORE_COLLECTIONS.admins, user.uid));
    if (!adminDoc.exists()) {
      return {
        authorized: false,
        error: `Email is verified (emailVerified: true), but missing Firestore allowlist document at admins/${AUTHORIZED_OWNER_UID}.`,
      };
    }

    const adminData = adminDoc.data() as Record<string, unknown> | undefined;
    if (adminData?.role !== undefined && adminData.role !== 'owner') {
      return {
        authorized: false,
        error: `Access denied: admins/${AUTHORIZED_OWNER_UID} does not grant owner role.`,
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
  password: string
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
      // and reload()/getIdToken(true) can run without creating another account. Dashboard stays locked.
      return {
        ok: false,
        verificationPending: {
          email: cred.user.email || cleanEmail,
          uid: cred.user.uid,
          emailVerified: false,
          message: `Signed in to Firebase Authentication, and checked account state with reload() and getIdToken(true): your email (${cred.user.email || cleanEmail}) is NOT verified yet (emailVerified: false).`,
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
      verificationMessage: `Verified account state via reload() and getIdToken(true): ${cred.user.email} is verified (emailVerified: true).`,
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
          message: `Refreshed account state via reload() and getIdToken(true): ${currentUser.email} is still NOT verified (emailVerified: false).`,
        },
      };
    }

    const access = await verifyOwnerAccess(currentUser);
    if (!access.authorized) {
      return {
        ok: false,
        error: access.error,
        verificationMessage: `Email is verified (emailVerified: true), but Firestore owner authorization failed.`,
      };
    }

    return {
      ok: true,
      session: userToOwnerSession(currentUser),
      verificationMessage: `Verified account state via reload() and getIdToken(true): ${currentUser.email} is verified (emailVerified: true).`,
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
      message:
        'Password reset emails are available once Firebase Authentication is configured. In Demo Mode, use Open Local Demo Mode or any 6+ character password.',
    };
  }

  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return {
      ok: false,
      message: 'Please enter the authorized owner email address before requesting a reset link.',
    };
  }

  if (cleanEmail !== AUTHORIZED_OWNER_EMAIL) {
    return {
      ok: false,
      message:
        'Access denied: password resets can only be issued for the authorized owner account.',
    };
  }

  try {
    await sendPasswordResetEmail(instances.auth, cleanEmail);
    return {
      ok: true,
      message: `Password reset email sent to ${cleanEmail}. Check your inbox (and spam folder) to choose a new password, then return here to sign in.`,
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
        message: `Signed in as ${user.email || AUTHORIZED_OWNER_EMAIL}, and checked with reload() + getIdToken(true): emailVerified is false. Please verify your email before opening the dashboard.`,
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
 * Validates login fields and creates an isolated in-memory demo session ONLY when Firebase is unconfigured.
 * Refuses execution once Firebase credentials are configured so Demo Mode cannot bypass owner auth.
 */
export function signInWithDemoCredentials(email: string, password: string): AuthResult {
  if (getFirebaseConfigStatus().configured) {
    return {
      ok: false,
      error:
        'Demo Mode is disabled because Firebase Authentication is active. Sign in with your authorized owner email and password.',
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
  if (getFirebaseConfigStatus().configured) {
    return {
      ok: false,
      error:
        'Demo Mode is disabled because Firebase Authentication is active. Sign in with your authorized owner email and password.',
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
