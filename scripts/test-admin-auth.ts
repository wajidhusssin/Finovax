import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mock } from 'node:test';
import { fileURLToPath } from 'node:url';
import express from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const PROD_STORE_PATH = path.join(REPO_ROOT, 'server-data', 'autopilot-store.json');

function sha256File(filePath: string): string | null {
  if (!fs.existsSync(filePath)) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function base64Url(input: unknown): string {
  const str = typeof input === 'string' ? input : JSON.stringify(input);
  return Buffer.from(str, 'utf8')
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function runTests() {
  const prodHashBefore = sha256File(PROD_STORE_PATH);
  let passed = 0;
  const pass = (label: string) => {
    passed += 1;
    console.log(`  [PASS] ${label}`);
  };

  let tempDir: string | null = null;

  try {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'finovax-admin-auth-test-'));
    const tempStorePath = path.join(tempDir, 'isolated-autopilot-store.json');
    if (fs.existsSync(PROD_STORE_PATH)) {
      fs.copyFileSync(PROD_STORE_PATH, tempStorePath);
    }
    process.env.FINOVAX_AUTOPILOT_STORE_PATH = tempStorePath;

    // ------------------------------------------------------------------
    // PART 1: Unmocked Production Demo Lockout & Server Auth Guard Tests
    // ------------------------------------------------------------------
    console.log('\n1. [REAL CODE / UNMOCKED] Production Demo Mode Lockout & Server Auth Guard');
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    delete process.env.VITE_FIREBASE_PROJECT_ID;

    try {
      const authReal = await import('../src/services/authService.ts');
      assert.equal(authReal.isProductionEnvironment(), true);
      assert.equal(authReal.isDemoModeAllowed(), false);
      assert.equal(authReal.getAuthConfigurationStatus().demoModeAllowed, false);

      const demoCredRes = authReal.signInWithDemoCredentials('wajid12.iub@gmail.com', 'password123');
      assert.equal(demoCredRes.ok, false);
      assert.match(demoCredRes.error || '', /Demo Mode is disabled/i);

      const quickDemoRes = authReal.createQuickDemoSession();
      assert.equal(quickDemoRes.ok, false);
      assert.match(quickDemoRes.error || '', /Demo Mode is disabled/i);
      pass('Client Demo Mode login & quick-demo strictly blocked in NODE_ENV=production');

      // Server API guard in production mode without Firebase configured
      const { createAutopilotRouter } = await import('../server/autopilot/routes.ts');
      const app = express();
      app.use(express.json({ limit: '64kb' }));
      app.use('/api', createAutopilotRouter());

      const server = http.createServer(app);
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
      try {
        const addr = server.address() as { port: number };
        const baseUrl = `http://127.0.0.1:${addr.port}`;

        const spoofProdDemo = await fetch(`${baseUrl}/api/autopilot/overview`, {
          headers: { 'x-finovax-demo-owner': 'true' },
        });
        assert.equal(spoofProdDemo.status, 401);

        // Configure Firebase project ID and verify strict token checks
        process.env.VITE_FIREBASE_PROJECT_ID = 'finovax-prod-guard-check';
        const unauthRes = await fetch(`${baseUrl}/api/autopilot/overview`);
        assert.equal(unauthRes.status, 401);

        const wrongEmailJwt = `${base64Url({ alg: 'RS256', kid: 'k1' })}.${base64Url({
          aud: 'finovax-prod-guard-check',
          iss: 'https://securetoken.google.com/finovax-prod-guard-check',
          sub: 'attacker-uid',
          email: 'attacker@example.com',
          email_verified: true,
          exp: Math.floor(Date.now() / 1000) + 3600,
        })}.${base64Url('bad')}`;
        const wrongEmailRes = await fetch(`${baseUrl}/api/autopilot/overview`, {
          headers: { Authorization: `Bearer ${wrongEmailJwt}` },
        });
        assert.equal(wrongEmailRes.status, 403);

        const unverifiedOwnerJwt = `${base64Url({ alg: 'RS256', kid: 'k1' })}.${base64Url({
          aud: 'finovax-prod-guard-check',
          iss: 'https://securetoken.google.com/finovax-prod-guard-check',
          sub: 'jjSzcoeDcNhewUk5NgL5IyGqU4T2',
          email: 'wajid12.iub@gmail.com',
          email_verified: false,
          exp: Math.floor(Date.now() / 1000) + 3600,
        })}.${base64Url('bad')}`;
        const unverifiedRes = await fetch(`${baseUrl}/api/autopilot/overview`, {
          headers: { Authorization: `Bearer ${unverifiedOwnerJwt}` },
        });
        assert.equal(unverifiedRes.status, 403);
        pass('Server authGuard rejects Demo header in production (401) and rejects wrong/unverified JWTs (403)');
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    } finally {
      if (prevNodeEnv === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = prevNodeEnv;
      }
      delete process.env.VITE_FIREBASE_PROJECT_ID;
    }

    // ------------------------------------------------------------------
    // PART 2: Static Security & UI Contract Checks (Zero Credential Storage)
    // ------------------------------------------------------------------
    console.log('\n2. [STATIC AUDIT] Login Page UI, No Credential Storage & Auth Gate Checks');
    const loginPageSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/pages/OwnerLoginPage.tsx'), 'utf8');
    const authServiceSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/services/authService.ts'), 'utf8');
    const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/App.tsx'), 'utf8');

    assert.doesNotMatch(loginPageSrc, /localStorage|sessionStorage/);
    assert.doesNotMatch(authServiceSrc, /localStorage|sessionStorage/);
    assert.doesNotMatch(loginPageSrc, /GoogleAuthProvider|signInWithPopup|createUserWithEmailAndPassword/);
    assert.match(loginPageSrc, /showPassword \? 'text' : 'password'/);
    assert.match(loginPageSrc, /id="owner-remember-me"/);
    assert.match(loginPageSrc, /viewMode === 'reset'/);
    assert.match(loginPageSrc, /if \(isSubmitting\) return;/);
    assert.match(loginPageSrc, /Refresh Verification Status/);
    assert.match(appSrc, /if \(isAdminPage\(currentPage\)\)[\s\S]*if \(!ownerSession\)/);
    assert.match(appSrc, /ownerSession\.authMode !== 'firebase'/);
    pass('OwnerLoginPage & authService contain zero localStorage/sessionStorage token storage, zero public signup/social bypasses, and full UI controls');

    // ------------------------------------------------------------------
    // PART 3: [MOCKED FIREBASE SDK] Complete Auth Flow Tests
    // ------------------------------------------------------------------
    console.log('\n3. [MOCKED FIREBASE SDK] Login, Remember Me, Unverified, Reset, Refresh & Logout');

    type MockUser = {
      uid: string;
      email: string;
      displayName: string;
      emailVerified: boolean;
      reloaded?: boolean;
    };

    const persistenceCalls: string[] = [];
    const verificationEmailsSent: string[] = [];
    const passwordResetEmailsSent: string[] = [];
    let signOutCalls = 0;
    let mockCurrentUser: MockUser | null = null;
    let mockAdminExists = true;
    let mockAdminRole: unknown = 'owner';
    let mockNextSignInErrorCode: string | null = null;
    let mockNextUserProfile: MockUser | null = null;
    let authStateListener: ((user: MockUser | null) => Promise<void> | void) | null = null;

    const LOCAL_PERSISTENCE = { type: 'LOCAL' };
    const SESSION_PERSISTENCE = { type: 'SESSION' };

    mock.module('firebase/auth', {
      namedExports: {
        browserLocalPersistence: LOCAL_PERSISTENCE,
        browserSessionPersistence: SESSION_PERSISTENCE,
        setPersistence: async (_auth: unknown, persistence: { type: string }) => {
          persistenceCalls.push(persistence.type);
        },
        signInWithEmailAndPassword: async (_auth: unknown, email: string, password: string) => {
          if (mockNextSignInErrorCode) {
            const err = Object.assign(new Error('Mock Firebase Auth error'), {
              code: mockNextSignInErrorCode,
            });
            mockNextSignInErrorCode = null;
            throw err;
          }
          if (password !== 'CorrectPass#2026') {
            throw Object.assign(new Error('Wrong password'), { code: 'auth/invalid-credential' });
          }
          mockCurrentUser =
            mockNextUserProfile ?? {
              uid: 'jjSzcoeDcNhewUk5NgL5IyGqU4T2',
              email,
              displayName: 'Wajid Hussain',
              emailVerified: true,
            };
          mockNextUserProfile = null;
          return { user: mockCurrentUser };
        },
        reload: async (user: MockUser) => {
          user.reloaded = true;
        },
        getIdToken: async () => 'mock-firebase-id-token',
        sendEmailVerification: async (user: MockUser) => {
          verificationEmailsSent.push(user.email);
        },
        sendPasswordResetEmail: async (_auth: unknown, email: string) => {
          passwordResetEmailsSent.push(email);
        },
        signOut: async () => {
          signOutCalls += 1;
          mockCurrentUser = null;
          if (authStateListener) {
            await authStateListener(null);
          }
        },
        onAuthStateChanged: (
          _auth: unknown,
          callback: (user: MockUser | null) => Promise<void> | void
        ) => {
          authStateListener = callback;
          return () => {
            authStateListener = null;
          };
        },
      },
    });

    mock.module('firebase/firestore', {
      namedExports: {
        doc: (_db: unknown, col: string, id: string) => ({ col, id }),
        getDoc: async (ref: { col: string; id: string }) => {
          if (ref.col === 'admins' && ref.id === 'jjSzcoeDcNhewUk5NgL5IyGqU4T2' && mockAdminExists) {
            return {
              exists: () => true,
              data: () => ({ role: mockAdminRole }),
            };
          }
          return {
            exists: () => false,
            data: () => undefined,
          };
        },
      },
    });

    mock.module('../src/services/firebase/firebaseConfig.ts', {
      namedExports: {
        getFirebaseConfigStatus: () => ({
          configured: true,
          source: 'env',
          projectId: 'mock-finovax-project',
          databaseId: '(default)',
          missingFields: [],
          setupMessage: 'Mocked Firebase configured',
        }),
      },
    });

    mock.module('../src/services/firebase/firebaseClient.ts', {
      namedExports: {
        getFirebaseInstances: () => ({
          app: {},
          db: {},
          auth: {
            get currentUser() {
              return mockCurrentUser;
            },
          },
        }),
        formatFirestoreUserError: () => 'Database access denied.',
      },
    });

    // Dynamic import after module mocks with cache-busting query string
    const authMocked = await import('../src/services/authService.ts?mocked=1');

    // 3a. Correct credentials + Remember Me = false -> browserSessionPersistence
    const okSessionRes = await authMocked.signInOwnerWithFirebaseEmail(
      'wajid12.iub@gmail.com',
      'CorrectPass#2026',
      false
    );
    assert.equal(okSessionRes.ok, true);
    assert.equal(okSessionRes.session?.authMode, 'firebase');
    assert.equal(okSessionRes.session?.emailVerified, true);
    assert.equal(persistenceCalls[0], 'SESSION');

    // 3b. Correct credentials + Remember Me = true -> browserLocalPersistence
    const okRememberRes = await authMocked.signInOwnerWithFirebaseEmail(
      'wajid12.iub@gmail.com',
      'CorrectPass#2026',
      true
    );
    assert.equal(okRememberRes.ok, true);
    assert.equal(persistenceCalls[1], 'LOCAL');
    pass('[MOCKED] Correct owner sign-in, admins/{uid} check, and Remember Me persistence (SESSION vs LOCAL) verified');

    // 3c. Incorrect password + short password + invalid email
    const badEmailRes = await authMocked.signInOwnerWithFirebaseEmail('not-an-email', 'CorrectPass#2026');
    assert.equal(badEmailRes.ok, false);
    const wrongPassRes = await authMocked.signInOwnerWithFirebaseEmail('wajid12.iub@gmail.com', 'WrongPass!999');
    assert.equal(wrongPassRes.ok, false);
    assert.match(wrongPassRes.error || '', /Invalid owner email or password/i);
    assert.doesNotMatch(wrongPassRes.error || '', /jjSzcoeDcNhewUk5NgL5IyGqU4T2/);
    pass('[MOCKED] Invalid credentials return safe non-leaking error message');

    // 3d. Unauthorized email & mismatched UID rejection
    const unauthorizedEmailRes = await authMocked.signInOwnerWithFirebaseEmail(
      'unauthorized.user@example.com',
      'CorrectPass#2026'
    );
    assert.equal(unauthorizedEmailRes.ok, false);
    assert.match(unauthorizedEmailRes.error || '', /Access denied/i);

    mockNextUserProfile = {
      uid: 'spoofed-uid-999',
      email: 'wajid12.iub@gmail.com',
      displayName: 'Spoofed',
      emailVerified: true,
    };
    const wrongUidRes = await authMocked.signInOwnerWithFirebaseEmail(
      'wajid12.iub@gmail.com',
      'CorrectPass#2026'
    );
    assert.equal(wrongUidRes.ok, false);
    assert.equal(signOutCalls >= 1, true);
    pass('[MOCKED] Unauthorized email and mismatched Firebase UID rejected and signed out');

    // 3e. Unverified email blocks dashboard, sends verification email, and unlocks only after emailVerified becomes true
    mockNextUserProfile = {
      uid: 'jjSzcoeDcNhewUk5NgL5IyGqU4T2',
      email: 'wajid12.iub@gmail.com',
      displayName: 'Wajid Hussain',
      emailVerified: false,
    };
    const unverifiedSignIn = await authMocked.signInOwnerWithFirebaseEmail(
      'wajid12.iub@gmail.com',
      'CorrectPass#2026'
    );
    assert.equal(unverifiedSignIn.ok, false);
    assert.equal(unverifiedSignIn.session, undefined);
    assert.equal(unverifiedSignIn.verificationPending?.emailVerified, false);

    const sendVerRes = await authMocked.sendOwnerVerificationEmail();
    assert.equal(sendVerRes.ok, true);
    assert.deepEqual(verificationEmailsSent, ['wajid12.iub@gmail.com']);

    const stillPendingRes = await authMocked.refreshSignedInOwnerVerification();
    assert.equal(stillPendingRes.ok, false);
    assert.equal(stillPendingRes.verificationPending?.emailVerified, false);

    // Flip verified flag -> refresh unlocks session
    mockCurrentUser!.emailVerified = true;
    const nowVerifiedRes = await authMocked.refreshSignedInOwnerVerification();
    assert.equal(nowVerifiedRes.ok, true);
    assert.equal(nowVerifiedRes.session?.emailVerified, true);
    pass('[MOCKED] Unverified email holds access, sends verification email, and unlocks only after verification');

    // 3f. Missing admins/{uid} allowlist or non-owner role denied
    mockAdminExists = false;
    const missingAdminRes = await authMocked.signInOwnerWithFirebaseEmail(
      'wajid12.iub@gmail.com',
      'CorrectPass#2026'
    );
    assert.equal(missingAdminRes.ok, false);
    assert.doesNotMatch(missingAdminRes.error || '', /jjSzcoeDcNhewUk5NgL5IyGqU4T2/);
    mockAdminExists = true;
    mockAdminRole = 'viewer';
    const wrongRoleRes = await authMocked.signInOwnerWithFirebaseEmail(
      'wajid12.iub@gmail.com',
      'CorrectPass#2026'
    );
    assert.equal(wrongRoleRes.ok, false);
    mockAdminRole = 'owner';
    pass('[MOCKED] Missing admins/{uid} doc and non-owner role rejected without leaking UID');

    // 3g. Password recovery validation & sending
    const badReset = await authMocked.sendOwnerPasswordReset('intruder@example.com');
    assert.equal(badReset.ok, false);
    assert.equal(passwordResetEmailsSent.length, 0);
    const okReset = await authMocked.sendOwnerPasswordReset('wajid12.iub@gmail.com');
    assert.equal(okReset.ok, true);
    assert.deepEqual(passwordResetEmailsSent, ['wajid12.iub@gmail.com']);
    pass('[MOCKED] Password recovery validates owner identity and triggers Firebase reset email');

    // 3h. Session restoration across page refresh (`onAuthStateChanged`) & Sign-Out clearing
    const observedSessions: unknown[] = [];
    const observedPending: unknown[] = [];
    const observedRejections: string[] = [];
    const unsub = authMocked.subscribeToOwnerAuth(
      (s) => observedSessions.push(s),
      (r) => observedRejections.push(r),
      (p) => observedPending.push(p)
    );
    assert.ok(authStateListener, 'onAuthStateChanged listener must register');

    // Simulate page reload restoring verified owner user
    await authStateListener!({
      uid: 'jjSzcoeDcNhewUk5NgL5IyGqU4T2',
      email: 'wajid12.iub@gmail.com',
      displayName: 'Wajid Hussain',
      emailVerified: true,
    });
    assert.equal((observedSessions.at(-1) as { authMode?: string })?.authMode, 'firebase');

    // Simulate sign-out clearing session
    await authMocked.signOutOwnerSession();
    assert.equal(observedSessions.at(-1), null);

    // Simulate restored unverified session -> must remain locked in pending state
    await authStateListener!({
      uid: 'jjSzcoeDcNhewUk5NgL5IyGqU4T2',
      email: 'wajid12.iub@gmail.com',
      displayName: 'Wajid Hussain',
      emailVerified: false,
    });
    assert.equal(observedSessions.at(-1), null);
    assert.equal((observedPending.at(-1) as { emailVerified?: boolean })?.emailVerified, false);

    // Simulate restored unauthorized account -> must reject & clear
    await authStateListener!({
      uid: 'other-uid',
      email: 'other@example.com',
      displayName: 'Other',
      emailVerified: true,
    });
    assert.equal(observedSessions.at(-1), null);
    assert.ok(observedRejections.length >= 1);
    unsub();
    pass('[MOCKED] Page refresh session restoration, unverified hold, unauthorized rejection & sign-out verified');

    // Verify production autopilot store remained completely untouched
    const prodHashAfter = sha256File(PROD_STORE_PATH);
    assert.equal(prodHashAfter, prodHashBefore, 'Production autopilot-store.json checksum changed!');
    console.log(`\n[PASS] Production store SHA-256 unchanged: ${prodHashAfter}`);
    console.log(`\nALL ${passed} ADMIN AUTH & SECURITY TEST SUITES PASSED!`);
  } finally {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }
}

runTests().catch((err) => {
  console.error('\nADMIN AUTH TEST SUITE FAILED:', err);
  process.exit(1);
});
