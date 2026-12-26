import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const PROD_STORE_PATH = path.join(REPO_ROOT, 'server-data', 'autopilot-store.json');

function getFileSha256(filePath: string): string | null {
  if (!fs.existsSync(filePath)) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

// 1. Snapshot production store existence, size, and SHA-256 checksum BEFORE any test setup or imports
const prodExistedBefore = fs.existsSync(PROD_STORE_PATH);
const prodHashBefore = getFileSha256(PROD_STORE_PATH);
const prodSizeBefore = prodExistedBefore ? fs.statSync(PROD_STORE_PATH).size : null;

async function jsonRequest<T = any>(
  baseUrl: string,
  route: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {}
): Promise<{ status: number; data: T }> {
  const response = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const data = (await response.json()) as T;
  return { status: response.status, data };
}

async function runOwnerApiTests() {
  assert.equal(prodExistedBefore, true, `Expected production store at ${PROD_STORE_PATH}`);
  assert.ok(prodHashBefore, 'Failed to compute initial SHA-256 checksum of production store');

  console.log('Starting Owner API & Owner Console End-to-End Tests...\n');
  console.log(`Initial production store SHA-256: ${prodHashBefore}`);

  let tempDir: string | null = null;
  let server: http.Server | null = null;
  let testError: unknown = null;

  try {
    // 2. Isolate test environment completely to a unique temporary directory BEFORE importing autopilot modules
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'finovax-owner-api-test-'));
    const tempStorePath = path.join(tempDir, `isolated-autopilot-store-${crypto.randomUUID()}.json`);
    fs.copyFileSync(PROD_STORE_PATH, tempStorePath);

    assert.notEqual(
      path.resolve(tempStorePath),
      path.resolve(PROD_STORE_PATH),
      'Temporary test store path must never equal production store path'
    );

    process.env.FINOVAX_AUTOPILOT_STORE_PATH = tempStorePath;
    delete process.env.GEMINI_API_KEY;
    delete process.env.VITE_FIREBASE_PROJECT_ID;
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    delete process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
    delete process.env.FIRESTORE_EMULATOR_HOST;

    const { createAutopilotRouter } = await import('../server/autopilot/routes.ts');
    const { loadAutopilotStore } = await import('../server/autopilot/store.ts');

    const app = express();
    app.use(express.json({ limit: '256kb' }));
    app.use('/api', createAutopilotRouter());
    let injectedPersistenceFailureObserved = false;
    app.use('/failure-api', createAutopilotRouter({
      persistStore: async () => {
        injectedPersistenceFailureObserved = true;
        throw new Error('simulated durable storage outage');
      },
    }));

    server = http.createServer(app);
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    assert.ok(address && typeof address === 'object', 'Ephemeral test server must expose port');
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const OWNER_HEADERS = { 'x-finovax-demo-owner': 'true' };

    // Test 1: Load isolated Autopilot Store
    const store = loadAutopilotStore();
    console.log(`1. Loaded isolated Autopilot Store with ${store.sources.length} configured sources (>=9 verified: PASS).`);
    assert.ok(store.sources.length >= 9, 'Expected at least 9 configured sources');
    assert.equal(process.env.FINOVAX_AUTOPILOT_STORE_PATH, tempStorePath);

    // Test 2: Authenticated Owner Overview & Autopilot Run (discoverOnly: true) against temporary store
    console.log('2. Testing Owner Overview and Autopilot Run / Scan Feeds endpoints...');
    const overviewRes = await jsonRequest(baseUrl, '/api/autopilot/overview', {
      method: 'GET',
      headers: OWNER_HEADERS,
    });
    assert.equal(overviewRes.status, 200, 'Authenticated owner overview must return HTTP 200');
    assert.equal(overviewRes.data.ok, true, 'Owner overview payload ok must be true');
    console.log('  [PASS] GET /api/autopilot/overview authenticated -> HTTP 200');

    const runRes = await jsonRequest(baseUrl, '/api/autopilot/run', {
      method: 'POST',
      headers: OWNER_HEADERS,
      body: { discoverOnly: true },
    });
    assert.equal(runRes.status, 200, 'Scan US Feeds (discoverOnly: true) must return HTTP 200');
    assert.equal(runRes.data.ok, true, 'Scan US Feeds ok flag must be true');
    assert.ok(runRes.data.log, 'Execution log present');
    console.log(`  [PASS] POST /api/autopilot/run (discoverOnly: true) -> HTTP ${runRes.status}`);

    // Test 3: Test individual source test endpoint for sample of configured sources
    console.log('3. Testing sample configured sources...');
    let testedCount = 0;
    for (const source of store.sources.slice(0, 3)) {
      const srcRes = await jsonRequest(baseUrl, `/api/autopilot/sources/${source.id}/test`, {
        method: 'POST',
        headers: OWNER_HEADERS,
      });
      assert.ok(srcRes.status === 200 || srcRes.status === 400, `Unexpected status ${srcRes.status}`);
      console.log(`  [PASS] POST /api/autopilot/sources/${source.id}/test ("${source.name}") -> HTTP ${srcRes.status}`);
      testedCount += 1;
    }
    console.log(`  [PASS] Verified sample of ${testedCount} sources (all ${store.sources.length} sources present in store catalog).`);

    // Test 4: API authentication & error responses (unauthenticated requests return 401 JSON)
    console.log('4. Testing API authentication & error responses...');
    const unauthOverview = await jsonRequest(baseUrl, '/api/autopilot/overview', {
      method: 'GET',
    });
    assert.equal(unauthOverview.status, 401, 'Unauthenticated GET /api/autopilot/overview must return HTTP 401');
    assert.equal(unauthOverview.data.ok, false);
    assert.ok(unauthOverview.data.error, 'Error message present on 401 response');
    console.log(`  [PASS] Unauthenticated GET /api/autopilot/overview -> HTTP ${unauthOverview.status}`);

    const unauthRun = await jsonRequest(baseUrl, '/api/autopilot/run', {
      method: 'POST',
      body: { discoverOnly: true },
    });
    assert.equal(unauthRun.status, 401, 'Unauthenticated POST /api/autopilot/run must return HTTP 401');
    assert.equal(unauthRun.data.ok, false);
    console.log(`  [PASS] Unauthenticated POST /api/autopilot/run -> HTTP ${unauthRun.status}`);

    // Test 5: a durable-store failure must never be reported as a successful settings save.
    const failedSave = await jsonRequest(baseUrl, '/failure-api/autopilot/settings', {
      method: 'PUT',
      headers: OWNER_HEADERS,
      body: { mode: 'Manual' },
    });
    assert.equal(injectedPersistenceFailureObserved, true, 'Injected persistence adapter must be called');
    assert.equal(failedSave.status, 503, 'A durable persistence failure must return HTTP 503');
    assert.equal(failedSave.data.ok, false, 'A failed durable save must not report ok=true');
    assert.match(failedSave.data.error, /not confirmed as saved/i, 'Failure response must clearly state save was not confirmed');
    console.log('  [PASS] PUT /autopilot/settings with simulated storage outage -> HTTP 503 (not reported as saved)');

    assert.equal(fs.existsSync(tempStorePath), true, 'Temporary isolated store must remain accessible during test run');
  } catch (err) {
    testError = err;
  } finally {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }

    // 4. Verify tracked production store checksum & size inside finally block
    let checksumError: unknown = null;
    try {
      const prodExistedAfter = fs.existsSync(PROD_STORE_PATH);
      const prodHashAfter = getFileSha256(PROD_STORE_PATH);
      const prodSizeAfter = prodExistedAfter ? fs.statSync(PROD_STORE_PATH).size : null;

      assert.equal(
        prodExistedAfter,
        prodExistedBefore,
        'Tracked server-data/autopilot-store.json existence state changed!'
      );
      assert.equal(
        prodHashAfter,
        prodHashBefore,
        `Tracked server-data/autopilot-store.json SHA-256 changed! Before: ${prodHashBefore}, After: ${prodHashAfter}`
      );
      assert.equal(
        prodSizeAfter,
        prodSizeBefore,
        `Tracked server-data/autopilot-store.json size changed! Before: ${prodSizeBefore}, After: ${prodSizeAfter}`
      );
      console.log(`\n[PASS] Production store SHA-256 verified unchanged: ${prodHashAfter}`);
    } catch (err) {
      checksumError = err;
    } finally {
      // 5. Always remove temporary directory, including when a test or checksum assertion fails
      if (tempDir) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }

    if (checksumError) {
      if (testError) {
        console.error('Owner API Test Error:', testError);
      }
      throw checksumError;
    }
    if (testError) {
      throw testError;
    }
  }

  console.log('\nALL OWNER API & CONSOLE TESTS PASSED SUCCESSFULLY!');
}

runOwnerApiTests().catch((err) => {
  console.error('Owner API Test Failed:', err);
  process.exit(1);
});

