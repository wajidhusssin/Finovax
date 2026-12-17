import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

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
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'finovax-auto-logout-test-'));
    const tempStorePath = path.join(tempDir, 'isolated-autopilot-store.json');
    if (fs.existsSync(PROD_STORE_PATH)) {
      fs.copyFileSync(PROD_STORE_PATH, tempStorePath);
    }
    process.env.FINOVAX_AUTOPILOT_STORE_PATH = tempStorePath;
    delete process.env.VITE_FIREBASE_PROJECT_ID;
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    delete process.env.FIREBASE_SERVICE_ACCOUNT_PATH;

    const {
      DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS,
      formatActiveAutoLogoutSummary,
      sanitizeAdminAutoLogoutSettings,
      validateAdminAutoLogoutInput,
    } = await import('../src/utils/adminSecuritySettings.ts');
    const { createInactivityController } = await import('../src/hooks/useAdminInactivityLogout.ts');
    const { InactivityWarningModal } = await import(
      '../src/components/dashboard/InactivityWarningModal.tsx'
    );
    const { OwnerSettingsSection } = await import(
      '../src/components/dashboard/TrackingAndSystemSections.tsx'
    );
    const { createAutopilotRouter } = await import('../server/autopilot/routes.ts');

    // ------------------------------------------------------------------
    // 1. Default 5-min, Min 1-min, Max 60-min & Validation Rules
    // ------------------------------------------------------------------
    console.log('\n1. Client/Server Validation & Timeout Boundaries (5m default, 1m min, 60m max)');
    assert.deepEqual(DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS, {
      autoLogoutEnabled: true,
      inactivityTimeoutMinutes: 5,
      warningBeforeLogoutSeconds: 30,
    });
    assert.match(formatActiveAutoLogoutSummary(DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS), /5 minutes \(30s countdown warning\)/);

    // Minimum 1 min with valid 5s..59s warning
    assert.equal(
      validateAdminAutoLogoutInput({
        autoLogoutEnabled: true,
        inactivityTimeoutMinutes: 1,
        warningBeforeLogoutSeconds: 5,
      }).ok,
      true
    );
    assert.equal(
      validateAdminAutoLogoutInput({
        autoLogoutEnabled: true,
        inactivityTimeoutMinutes: 1,
        warningBeforeLogoutSeconds: 59,
      }).ok,
      true
    );
    // Reject 60s warning when timeout is 1 minute (must be strictly shorter than 60s)
    assert.equal(
      validateAdminAutoLogoutInput({
        autoLogoutEnabled: true,
        inactivityTimeoutMinutes: 1,
        warningBeforeLogoutSeconds: 60,
      }).ok,
      false
    );

    // Maximum 60 min with 60s warning
    assert.equal(
      validateAdminAutoLogoutInput({
        autoLogoutEnabled: true,
        inactivityTimeoutMinutes: 60,
        warningBeforeLogoutSeconds: 60,
      }).ok,
      true
    );

    // Invalid timeout / warning values
    for (const invalid of [
      null,
      {},
      { autoLogoutEnabled: 'yes', inactivityTimeoutMinutes: 5, warningBeforeLogoutSeconds: 30 },
      { autoLogoutEnabled: true, inactivityTimeoutMinutes: 0, warningBeforeLogoutSeconds: 30 },
      { autoLogoutEnabled: true, inactivityTimeoutMinutes: -5, warningBeforeLogoutSeconds: 30 },
      { autoLogoutEnabled: true, inactivityTimeoutMinutes: 61, warningBeforeLogoutSeconds: 30 },
      { autoLogoutEnabled: true, inactivityTimeoutMinutes: 2.5, warningBeforeLogoutSeconds: 30 },
      { autoLogoutEnabled: true, inactivityTimeoutMinutes: 5, warningBeforeLogoutSeconds: 4 },
      { autoLogoutEnabled: true, inactivityTimeoutMinutes: 5, warningBeforeLogoutSeconds: 61 },
      { autoLogoutEnabled: true, inactivityTimeoutMinutes: 5, warningBeforeLogoutSeconds: 15.2 },
    ]) {
      assert.equal(validateAdminAutoLogoutInput(invalid).ok, false, `Expected invalid payload rejected: ${JSON.stringify(invalid)}`);
    }

    // Defensive fallback for missing or corrupted persisted objects
    assert.deepEqual(sanitizeAdminAutoLogoutSettings(undefined), DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS);
    assert.deepEqual(
      sanitizeAdminAutoLogoutSettings({ autoLogoutEnabled: 'bad', inactivityTimeoutMinutes: 999, warningBeforeLogoutSeconds: 1 }),
      DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS
    );
    pass('Default 5m, 1m min, 60m max, warning < timeout, invalid rejections, and safe defaults verified');

    // ------------------------------------------------------------------
    // 2. Controller Timing: Countdown, Stay Logged In, Activity vs Polling, Disabled
    // ------------------------------------------------------------------
    console.log('\n2. Inactivity Controller: Countdown, Stay Logged In, Activity Reset, Polling Isolation & Disabled Mode');
    let fakeNow = 1_700_000_000_000;
    let autoLogouts = 0;

    // 2a. Default 5-minute timeout + 30s warning countdown + Stay Logged In
    const ctrl = createInactivityController({
      authenticated: true,
      settings: DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS,
      now: () => fakeNow,
      onAutoLogout: () => {
        autoLogouts += 1;
      },
    });

    // Advance 4m 29s -> still active, no warning
    fakeNow += 269_000;
    let evalRes = ctrl.evaluate();
    assert.equal(evalRes.phase, 'active');
    assert.equal(evalRes.warningVisible, false);

    // Background polling does NOT call recordUserActivity; advancing 2s enters warning (29s left)
    fakeNow += 2_000;
    evalRes = ctrl.evaluate();
    assert.equal(evalRes.phase, 'warning');
    assert.equal(evalRes.warningVisible, true);
    assert.equal(evalRes.secondsRemaining, 29);

    // Advance 20s -> countdown shows 9s
    fakeNow += 20_000;
    evalRes = ctrl.evaluate();
    assert.equal(evalRes.phase, 'warning');
    assert.equal(evalRes.secondsRemaining, 9);
    assert.equal(autoLogouts, 0);

    // Click "Stay Logged In" -> resets timer cleanly to full 5 minutes and hides warning
    ctrl.stayLoggedIn();
    evalRes = ctrl.evaluate();
    assert.equal(evalRes.phase, 'active');
    assert.equal(evalRes.warningVisible, false);

    // Simulate user mouse/keyboard/scroll/touch activity after 3m -> extends deadline by another 5m from that activity
    fakeNow += 180_000;
    assert.equal(ctrl.recordUserActivity(false), true);
    fakeNow += 269_000;
    evalRes = ctrl.evaluate();
    assert.equal(evalRes.phase, 'active'); // Because user activity at +3m reset it!

    // Now advance 31s more without activity -> reaches 5m idle since last activity -> auto logout
    fakeNow += 31_000;
    evalRes = ctrl.evaluate();
    assert.equal(evalRes.phase, 'expired');
    assert.equal(autoLogouts, 1);

    // 2b. Changing timeout while logged in (switch to 1 min + 10s warning immediately)
    ctrl.stayLoggedIn();
    ctrl.updateSettings({
      autoLogoutEnabled: true,
      inactivityTimeoutMinutes: 1,
      warningBeforeLogoutSeconds: 10,
    });
    fakeNow += 52_000;
    evalRes = ctrl.evaluate();
    assert.equal(evalRes.phase, 'warning');
    assert.equal(evalRes.secondsRemaining, 8);
    fakeNow += 8_000;
    evalRes = ctrl.evaluate();
    assert.equal(evalRes.phase, 'expired');
    assert.equal(autoLogouts, 2);

    // 2c. Maximum 60-minute timeout check
    const maxCtrl = createInactivityController({
      authenticated: true,
      settings: { autoLogoutEnabled: true, inactivityTimeoutMinutes: 60, warningBeforeLogoutSeconds: 60 },
      now: () => fakeNow,
      onAutoLogout: () => {
        autoLogouts += 1;
      },
    });
    fakeNow += 59 * 60_000 + 1_000;
    evalRes = maxCtrl.evaluate();
    assert.equal(evalRes.phase, 'warning');
    assert.equal(evalRes.secondsRemaining, 59);
    fakeNow += 59_000;
    evalRes = maxCtrl.evaluate();
    assert.equal(evalRes.phase, 'expired');
    assert.equal(autoLogouts, 3);

    // 2d. Disabled timeout behavior -> never warns or auto-logs out even after hours
    const disabledCtrl = createInactivityController({
      authenticated: true,
      settings: { autoLogoutEnabled: false, inactivityTimeoutMinutes: 5, warningBeforeLogoutSeconds: 30 },
      now: () => fakeNow,
      onAutoLogout: () => {
        autoLogouts += 1;
      },
    });
    fakeNow += 5 * 60 * 60_000;
    evalRes = disabledCtrl.evaluate();
    assert.equal(evalRes.phase, 'disabled');
    assert.equal(evalRes.warningVisible, false);
    assert.equal(autoLogouts, 3); // Unchanged!
    pass('Timing boundaries, countdown, Stay Logged In, user activity vs background polling, live timeout update & disabled behavior verified');

    // ------------------------------------------------------------------
    // 3. Multiple Tabs Consistency (Activity, Settings Sync & Auto/Manual Logout)
    // ------------------------------------------------------------------
    console.log('\n3. Multi-Tab Consistency (Activity, Settings Sync & Logout)');
    let tab1LogoutCount = 0;
    let tab2RemoteLogoutReason: string | null = null;
    let tab2RemoteSettings: unknown = null;
    const busMessages: unknown[] = [];

    const tab1 = createInactivityController({
      authenticated: true,
      settings: DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS,
      now: () => fakeNow,
      throttleMs: 0,
      onAutoLogout: () => {
        tab1LogoutCount += 1;
      },
      onBroadcast: (msg) => {
        busMessages.push(msg);
        const res = tab2.receiveRemoteMessage(msg);
        if (res.logoutReason) tab2RemoteLogoutReason = res.logoutReason;
        if (res.settings) tab2RemoteSettings = res.settings;
      },
    });

    const tab2 = createInactivityController({
      authenticated: true,
      settings: DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS,
      now: () => fakeNow,
      throttleMs: 0,
    });

    // Advance 4m 40s -> Tab 2 enters warning
    fakeNow += 280_000;
    assert.equal(tab2.evaluate().phase, 'warning');

    // User interacts in Tab 1 -> broadcasts activity to Tab 2, clearing Tab 2's warning
    tab1.recordUserActivity(true);
    assert.equal(tab2.evaluate().phase, 'active');

    // Owner updates settings in Tab 1 -> Tab 2 receives new 10m policy immediately
    tab1.updateSettings(
      { autoLogoutEnabled: true, inactivityTimeoutMinutes: 10, warningBeforeLogoutSeconds: 45 },
      true
    );
    assert.deepEqual(
      (tab2RemoteSettings as { inactivityTimeoutMinutes?: number })?.inactivityTimeoutMinutes,
      10
    );
    assert.equal(tab2.getSettings().inactivityTimeoutMinutes, 10);

    // Tab 1 hits 10-minute inactivity expiration -> broadcasts inactivity logout to Tab 2
    fakeNow += 10 * 60_000;
    tab1.evaluate();
    assert.equal(tab1LogoutCount, 1);
    assert.equal(tab2RemoteLogoutReason, 'inactivity');
    assert.ok(busMessages.length >= 3);
    pass('Multi-tab activity reset, settings sync, and synchronized auto-logout verified');

    // ------------------------------------------------------------------
    // 4. Server Persistence, Authorization & Isolated Store Verification
    // ------------------------------------------------------------------
    console.log('\n4. Server API Persistence, Validation & Unauthorized Access Protection');
    const app = express();
    app.use(express.json({ limit: '64kb' }));
    app.use('/api', createAutopilotRouter());
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

    try {
      const addr = server.address() as { port: number };
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      // 4a. Unauthenticated requests rejected (401)
      const unauthGet = await fetch(`${baseUrl}/api/autopilot/security-settings`);
      assert.equal(unauthGet.status, 401);
      const unauthPut = await fetch(`${baseUrl}/api/autopilot/security-settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoLogoutEnabled: false, inactivityTimeoutMinutes: 5, warningBeforeLogoutSeconds: 30 }),
      });
      assert.equal(unauthPut.status, 401);

      // 4b. Authenticated read returns safe 5m/30s defaults when store has no saved security key yet
      const initGet = await fetch(`${baseUrl}/api/autopilot/security-settings`, {
        headers: { 'x-finovax-demo-owner': 'true' },
      });
      assert.equal(initGet.status, 200);
      const initJson = (await initGet.json()) as { ok: boolean; securitySettings: { autoLogoutEnabled: boolean; inactivityTimeoutMinutes: number; warningBeforeLogoutSeconds: number } };
      assert.equal(initJson.ok, true);
      assert.equal(initJson.securitySettings.autoLogoutEnabled, true);
      assert.equal(initJson.securitySettings.inactivityTimeoutMinutes, 5);
      assert.equal(initJson.securitySettings.warningBeforeLogoutSeconds, 30);

      // 4c. Server rejects invalid values cleanly (400)
      const invalidPut = await fetch(`${baseUrl}/api/autopilot/security-settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-finovax-demo-owner': 'true',
        },
        body: JSON.stringify({
          autoLogoutEnabled: true,
          inactivityTimeoutMinutes: 1,
          warningBeforeLogoutSeconds: 60, // Not strictly shorter than 60s!
        }),
      });
      assert.equal(invalidPut.status, 400);

      const outOfRangePut = await fetch(`${baseUrl}/api/autopilot/security-settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-finovax-demo-owner': 'true',
        },
        body: JSON.stringify({
          autoLogoutEnabled: true,
          inactivityTimeoutMinutes: 75,
          warningBeforeLogoutSeconds: 30,
        }),
      });
      assert.equal(outOfRangePut.status, 400);

      // 4d. Save valid 15m / 45s policy -> persists to isolated temp store and restores on subsequent GET & overview
      const validPut = await fetch(`${baseUrl}/api/autopilot/security-settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-finovax-demo-owner': 'true',
        },
        body: JSON.stringify({
          autoLogoutEnabled: true,
          inactivityTimeoutMinutes: 15,
          warningBeforeLogoutSeconds: 45,
        }),
      });
      assert.equal(validPut.status, 200);
      const validJson = (await validPut.json()) as { ok: boolean; securitySettings: { autoLogoutEnabled: boolean; inactivityTimeoutMinutes: number; warningBeforeLogoutSeconds: number } };
      assert.equal(validJson.securitySettings.inactivityTimeoutMinutes, 15);
      assert.equal(validJson.securitySettings.warningBeforeLogoutSeconds, 45);

      const restoredGet = await fetch(`${baseUrl}/api/autopilot/security-settings`, {
        headers: { 'x-finovax-demo-owner': 'true' },
      });
      assert.equal(restoredGet.status, 200);
      const restoredJson = (await restoredGet.json()) as { securitySettings: { inactivityTimeoutMinutes: number; warningBeforeLogoutSeconds: number } };
      assert.equal(restoredJson.securitySettings.inactivityTimeoutMinutes, 15);
      assert.equal(restoredJson.securitySettings.warningBeforeLogoutSeconds, 45);

      const overviewRes = await fetch(`${baseUrl}/api/autopilot/overview`, {
        headers: { 'x-finovax-demo-owner': 'true' },
      });
      assert.equal(overviewRes.status, 200);
      const overviewJson = (await overviewRes.json()) as { settings: { security?: { inactivityTimeoutMinutes: number } } };
      assert.equal(overviewJson.settings.security?.inactivityTimeoutMinutes, 15);

      // 4e. Production mode & Firebase JWT enforcement on security-settings routes
      const prevNodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      process.env.VITE_FIREBASE_PROJECT_ID = 'finovax-security-guard-test';
      try {
        const spoofPut = await fetch(`${baseUrl}/api/autopilot/security-settings`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'x-finovax-demo-owner': 'true',
          },
          body: JSON.stringify({
            autoLogoutEnabled: false,
            inactivityTimeoutMinutes: 5,
            warningBeforeLogoutSeconds: 30,
          }),
        });
        assert.equal(spoofPut.status, 401);

        const wrongEmailJwt = `${base64Url({ alg: 'RS256', kid: 'k1' })}.${base64Url({
          aud: 'finovax-security-guard-test',
          iss: 'https://securetoken.google.com/finovax-security-guard-test',
          sub: 'attacker-uid',
          email: 'attacker@example.com',
          email_verified: true,
          exp: Math.floor(Date.now() / 1000) + 3600,
        })}.${base64Url('bad')}`;
        const attackerPut = await fetch(`${baseUrl}/api/autopilot/security-settings`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${wrongEmailJwt}`,
          },
          body: JSON.stringify({
            autoLogoutEnabled: false,
            inactivityTimeoutMinutes: 5,
            warningBeforeLogoutSeconds: 30,
          }),
        });
        assert.equal(attackerPut.status, 403);
      } finally {
        if (prevNodeEnv === undefined) {
          delete process.env.NODE_ENV;
        } else {
          process.env.NODE_ENV = prevNodeEnv;
        }
        delete process.env.VITE_FIREBASE_PROJECT_ID;
      }

      // 4f. Save explicit disabled toggle -> restores cleanly as disabled
      const disablePut = await fetch(`${baseUrl}/api/autopilot/security-settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-finovax-demo-owner': 'true',
        },
        body: JSON.stringify({
          autoLogoutEnabled: false,
          inactivityTimeoutMinutes: 5,
          warningBeforeLogoutSeconds: 30,
        }),
      });
      assert.equal(disablePut.status, 200);
      const restoredDisabled = await (
        await fetch(`${baseUrl}/api/autopilot/security-settings`, {
          headers: { 'x-finovax-demo-owner': 'true' },
        })
      ).json() as { securitySettings: { autoLogoutEnabled: boolean } };
      assert.equal(restoredDisabled.securitySettings.autoLogoutEnabled, false);
      pass('Server GET/PUT persistence, validation (400), session restoration, and owner-only auth checks (401/403) verified');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    // ------------------------------------------------------------------
    // 5. UI Render & Zero Auth-Token Storage Audit
    // ------------------------------------------------------------------
    console.log('\n5. Security UI Render & Zero Credential Storage Checks');
    const settingsHtml = renderToStaticMarkup(
      React.createElement(OwnerSettingsSection, {
        session: {
          uid: 'jjSzcoeDcNhewUk5NgL5IyGqU4T2',
          email: 'wajid12.iub@gmail.com',
          displayName: 'Wajid Hussain',
          role: 'Owner (Firebase Auth)',
          authMode: 'firebase',
          emailVerified: true,
          signedInAt: '12:00 PM',
        },
        offers: [],
        dbStatus: {
          mode: 'firestore',
          canPersistToCloud: true,
          statusMessage: 'Connected',
          collections: [],
        },
        securitySettings: {
          autoLogoutEnabled: true,
          inactivityTimeoutMinutes: 15,
          warningBeforeLogoutSeconds: 45,
        },
        isLoadingSecuritySettings: false,
        securitySettingsError: null,
        onSaveSecuritySettings: async () => ({ ok: true }),
        onResetAllData: () => {},
      })
    );
    assert.match(settingsHtml, /Security — Automatic Inactivity Logout/);
    assert.match(settingsHtml, /Enable Automatic Logout/);
    assert.match(settingsHtml, /id="security-inactivity-minutes"/);
    assert.match(settingsHtml, /id="security-warning-seconds"/);
    assert.match(settingsHtml, /Save Settings/);
    assert.match(settingsHtml, /15 minutes \(45s countdown warning\)/);

    const warningHtml = renderToStaticMarkup(
      React.createElement(InactivityWarningModal, {
        open: true,
        secondsRemaining: 24,
        totalWarningSeconds: 30,
        onStayLoggedIn: () => {},
        onSignOutNow: () => {},
      })
    );
    assert.match(warningHtml, /role="alertdialog"/);
    assert.match(warningHtml, /24s/);
    assert.match(warningHtml, /Stay Logged In/);
    assert.match(warningHtml, /Sign Out Now/);

    const hookSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/hooks/useAdminInactivityLogout.ts'), 'utf8');
    const sectionsSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'src/components/dashboard/TrackingAndSystemSections.tsx'),
      'utf8'
    );
    assert.doesNotMatch(hookSrc, /getIdToken|password|Authorization|credential/i);
    assert.doesNotMatch(sectionsSrc, /localStorage|sessionStorage/);
    pass('Settings -> Security UI, InactivityWarningModal SSR render & zero-credential browser storage audit verified');

    const prodHashAfter = sha256File(PROD_STORE_PATH);
    assert.equal(prodHashAfter, prodHashBefore, 'Production autopilot-store.json checksum changed!');
    console.log(`\n[PASS] Production store SHA-256 unchanged: ${prodHashAfter}`);
    console.log(`\nALL ${passed} CONFIGURABLE ADMIN AUTO-LOGOUT TEST SUITES PASSED!`);
  } finally {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }
}

runTests().catch((err) => {
  console.error('\nADMIN AUTO-LOGOUT TEST SUITE FAILED:', err);
  process.exit(1);
});
