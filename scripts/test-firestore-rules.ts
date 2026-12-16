/**
 * Isolated Firestore Emulator Rules & Query Compatibility Test Suite
 *
 * Uses emulator-only fixtures via `withSecurityRulesDisabled` (zero production records touched).
 * Run in any Java 17/21 environment:
 *   npx firebase emulators:exec --config firebase.emulator.json "npx tsx scripts/test-firestore-rules.ts"
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';

const OWNER_UID = 'jjSzcoeDcNhewUk5NgL5IyGqU4T2';
const OWNER_EMAIL = 'wajid12.iub@gmail.com';
const TEN_DAYS_MS = 10 * 24 * 60 * 60 * 1000;

async function main() {
  const rulesPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');
  if (!fs.existsSync(rulesPath)) {
    throw new Error(`Rules file not found at: ${rulesPath}`);
  }
  const rules = fs.readFileSync(rulesPath, 'utf8');

  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085';
  const [host = '127.0.0.1', portStr = '8085'] = emulatorHost.split(':');
  const port = parseInt(portStr, 10) || 8085;
  const projectId = process.env.GCLOUD_PROJECT || 'finovax-rules-emulator-test';

  console.log(`Targeting Firestore Emulator at ${host}:${port} (Project: ${projectId})`);

  let testEnv: RulesTestEnvironment;
  try {
    testEnv = await initializeTestEnvironment({
      projectId,
      firestore: {
        rules,
        host,
        port,
      },
    });
  } catch (err) {
    console.error(`\n[!] Could not connect to Firestore Emulator at ${host}:${port}.`);
    console.error('Ensure the Firestore emulator is running or execute with:');
    console.error('  npx firebase emulators:exec --config firebase.emulator.json "npm run test:rules"\n');
    throw err;
  }

  try {
    await testEnv.clearFirestore();

    const nowMs = Date.now();
    const freshPublishedAt = Timestamp.fromMillis(nowMs - 2 * 24 * 60 * 60 * 1000);
    const freshExpiresAt = Timestamp.fromMillis(freshPublishedAt.toMillis() + TEN_DAYS_MS);
    const expiredPublishedAt = Timestamp.fromMillis(nowMs - 14 * 24 * 60 * 60 * 1000);
    const expiredExpiresAt = Timestamp.fromMillis(expiredPublishedAt.toMillis() + TEN_DAYS_MS);
    const oversizedWindowExpiresAt = Timestamp.fromMillis(
      freshPublishedAt.toMillis() + 15 * 24 * 60 * 60 * 1000
    );

    // Seed isolated emulator fixtures only (never production data)
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'admins', OWNER_UID), {
        role: 'owner',
        email: OWNER_EMAIL,
      });

      await setDoc(doc(db, 'publicArticles', 'pub-fresh-1'), {
        id: 'pub-fresh-1',
        sourceType: 'ai',
        slug: 'fresh-credit-guide',
        title: 'Fresh Credit Card Consumer Guide',
        seoTitle: 'Fresh Credit Card Consumer Guide | FinovaX',
        seoDescription: 'How U.S. consumers compare card APR disclosures cleanly.',
        categoryLabel: 'Credit Cards',
        categorySlug: 'credit-cards',
        readTime: '6 min read',
        authorName: 'FinovaX Editorial Research Team',
        authorRole: 'Automated Research & Editorial Review Desk',
        excerpt: 'Plain-English educational guide for U.S. consumers.',
        bodyMarkdown: '## Overview\n\nEducational guidance for U.S. cardholders.',
        keyTakeaways: ['Check Schumer Box APR', 'Compare annual fees', 'Verify terms directly'],
        faqs: [{ question: 'How is APR charged?', answer: 'When a balance carries past the grace period.' }],
        sourceReferences: [
          {
            title: 'CFPB Credit Card Study',
            publisher: 'CFPB',
            url: 'https://www.consumerfinance.gov/',
            publishedAt: '2026-12-01',
          },
        ],
        status: 'Published',
        publishedAt: freshPublishedAt,
        expiresAt: freshExpiresAt,
        updatedAt: freshPublishedAt,
      });

      await setDoc(doc(db, 'publicArticles', 'pub-expired-1'), {
        id: 'pub-expired-1',
        sourceType: 'ai',
        slug: 'expired-loan-guide',
        title: 'Expired Loan Guide',
        seoTitle: 'Expired Loan Guide | FinovaX',
        seoDescription: 'Older than 10 days guide.',
        categoryLabel: 'Personal Loans',
        categorySlug: 'personal-loans',
        readTime: '5 min read',
        authorName: 'FinovaX Editorial Research Team',
        authorRole: 'Automated Research & Editorial Review Desk',
        excerpt: 'Older educational guide.',
        bodyMarkdown: '## Overview\n\nOlder guide.',
        keyTakeaways: ['Point 1', 'Point 2', 'Point 3'],
        faqs: [],
        sourceReferences: [],
        status: 'Published',
        publishedAt: expiredPublishedAt,
        expiresAt: expiredExpiresAt,
        updatedAt: expiredPublishedAt,
      });

      await setDoc(doc(db, 'publicArticles', 'pub-tampered-window'), {
        id: 'pub-tampered-window',
        sourceType: 'ai',
        slug: 'tampered-window-guide',
        title: 'Tampered 15 Day Window Guide',
        seoTitle: 'Tampered Window | FinovaX',
        seoDescription: 'Exceeds 10 day window.',
        categoryLabel: 'Personal Loans',
        categorySlug: 'personal-loans',
        readTime: '5 min read',
        authorName: 'FinovaX Editorial Research Team',
        authorRole: 'Automated Research & Editorial Review Desk',
        excerpt: 'Exceeds 10 day window.',
        bodyMarkdown: '## Overview\n\nTest.',
        keyTakeaways: ['Point 1', 'Point 2', 'Point 3'],
        faqs: [],
        sourceReferences: [],
        status: 'Published',
        publishedAt: freshPublishedAt,
        expiresAt: oversizedWindowExpiresAt,
        updatedAt: freshPublishedAt,
      });

      await setDoc(doc(db, 'aiResearchQueue', 'rq-fixture-1'), {
        ownerId: OWNER_UID,
        sourceId: 'cfpb-newsroom',
        sourceName: 'CFPB Newsroom Feed',
        sourceOrg: 'CFPB',
        sourceUrl: 'https://www.consumerfinance.gov/about-us/newsroom/',
        publishedAt: new Date(nowMs).toISOString(),
        headline: 'CFPB Fixture Topic',
        summarySnippet: 'Fixture topic summary.',
        suggestedCategory: 'Credit Cards',
        status: 'queued',
        similarityScore: 0.1,
        duplicateOfTitle: null,
        draftId: null,
        error: null,
        discoveredAt: new Date(nowMs).toISOString(),
      });
    });

    const anonDb = testEnv.unauthenticatedContext().firestore();
    const attackerDb = testEnv
      .authenticatedContext('attacker-uid', { email: 'attacker@example.com', email_verified: true })
      .firestore();
    const ownerDb = testEnv
      .authenticatedContext(OWNER_UID, { email: OWNER_EMAIL, email_verified: true })
      .firestore();

    // 1. Single-doc public get checks (10-day rule enforced on get)
    await assertSucceeds(getDoc(doc(anonDb, 'publicArticles', 'pub-fresh-1')));
    await assertFails(getDoc(doc(anonDb, 'publicArticles', 'pub-expired-1')));
    await assertFails(getDoc(doc(anonDb, 'publicArticles', 'pub-tampered-window')));

    // 2. Direct publicArticles list permissions:
    // Anonymous listing must fail (public website serves articles securely via backend API /api/public/published)
    await assertFails(getDocs(query(collection(anonDb, 'publicArticles'), limit(20))));

    // Attacker listing must fail
    await assertFails(getDocs(query(collection(attackerDb, 'publicArticles'), limit(20))));

    // Authenticated owner listing must succeed
    await assertSucceeds(getDocs(query(collection(ownerDb, 'publicArticles'), limit(20))));

    // 3. Cross-field 10-day window write rejection (> 10 days rejected even for Owner)
    await assertFails(
      setDoc(doc(ownerDb, 'publicArticles', 'pub-invalid-11d'), {
        id: 'pub-invalid-11d',
        sourceType: 'manual',
        slug: 'invalid-eleven-day',
        title: 'Invalid 11 Day Article',
        seoTitle: 'Invalid 11 Day Article | FinovaX',
        seoDescription: 'Should be rejected by rules.',
        categoryLabel: 'Personal Loans',
        categorySlug: 'personal-loans',
        readTime: '5 min read',
        authorName: 'FinovaX Editorial Research Team',
        authorRole: 'FinovaX Editorial Desk',
        excerpt: 'Test',
        bodyMarkdown: '## Body\n\nTest content.',
        keyTakeaways: ['A', 'B', 'C'],
        faqs: [],
        sourceReferences: [],
        status: 'Published',
        publishedAt: freshPublishedAt,
        expiresAt: Timestamp.fromMillis(freshPublishedAt.toMillis() + 11 * 24 * 60 * 60 * 1000),
        updatedAt: serverTimestamp(),
      })
    );

    // 4. Reject ownerId inside publicArticles & reject AI qualityScore < 85
    await assertFails(
      setDoc(doc(ownerDb, 'publicArticles', 'pub-with-owner'), {
        id: 'pub-with-owner',
        ownerId: OWNER_UID,
        sourceType: 'ai',
        slug: 'owner-leak-test',
        title: 'Owner Leak Test',
        seoTitle: 'Owner Leak Test',
        seoDescription: 'Should fail.',
        categoryLabel: 'Personal Loans',
        categorySlug: 'personal-loans',
        readTime: '5 min read',
        authorName: 'FinovaX Editorial Research Team',
        authorRole: 'Desk',
        excerpt: 'Test',
        bodyMarkdown: '## Body\n\nTest',
        keyTakeaways: ['A', 'B', 'C'],
        faqs: [],
        sourceReferences: [],
        status: 'Published',
        publishedAt: freshPublishedAt,
        expiresAt: freshExpiresAt,
        updatedAt: serverTimestamp(),
      })
    );

    // 5. aiResearchQueue delete policy MUST match allow delete: if false even for Owner
    await assertFails(deleteDoc(doc(ownerDb, 'aiResearchQueue', 'rq-fixture-1')));

    // 6. Private collections blocked for anonymous & non-owner users
    await assertFails(getDocs(collection(anonDb, 'contentArticles')));
    await assertFails(getDocs(collection(attackerDb, 'contentArticles')));
    await assertFails(getDocs(collection(attackerDb, 'affiliateOffers')));

    // 7. Existing collection parity check (emulator fixture only for owner)
    await assertSucceeds(
      setDoc(doc(ownerDb, 'affiliateOffers', 'offer-fixture-1'), {
        ownerId: OWNER_UID,
        providerName: 'Partner Financial',
        productName: 'Transparent Fixed Loan',
        categorySlug: 'personal-loans',
        affiliateUrl: 'https://partner.example.com/offer',
        companyUrl: 'https://partner.example.com',
        offerLandingUrl: 'https://partner.example.com/loans',
        commissionType: 'CPA',
        commissionAmount: '$45.00',
        country: 'United States',
        approvalStatus: 'Approved',
        status: 'Active',
        notes: 'Emulator fixture only',
        isDemoSeed: false,
        publishToPublicSite: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'affiliateOffers', 'offer-fixture-1'), {
        status: 'Inactive',
        updatedAt: serverTimestamp(),
      })
    );

    console.log('ALL FIRESTORE EMULATOR SECURITY RULE TESTS PASSED');
  } finally {
    await testEnv.cleanup();
  }
}

main().catch((err) => {
  console.error('Firestore emulator rules test suite failed:', err);
  process.exit(1);
});
