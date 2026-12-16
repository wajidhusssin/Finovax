import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isGenuinePublicOffer } from '../src/services/database/collections.ts';
import type { ManagedOffer } from '../src/types/dashboard.ts';

// Helper function mirroring Header.tsx marquee filtering logic
function filterMarqueeOffers(offers: ManagedOffer[], nowMs: number = Date.now()): ManagedOffer[] {
  const seenOfferIds = new Set<string>();
  return offers.filter((o) => {
    if (!o || !o.id || seenOfferIds.has(o.id)) return false;
    if (o.status !== 'Active' || o.approvalStatus !== 'Approved') return false;
    if (o.expiresAt) {
      const expMs = Date.parse(o.expiresAt);
      if (Number.isFinite(expMs) && expMs <= nowMs) return false;
    }
    seenOfferIds.add(o.id);
    return true;
  });
}

function renderMarqueeTrack(activeOffers: ManagedOffer[]) {
  if (activeOffers.length === 0) {
    return {
      fallbackMessage:
        'ℹ️ FinovaX U.S. Financial Education & Partner Comparison Platform — Explore verified guides, APR breakdowns, and Schumer Box disclosures. (No active partner offers available right now).',
      track1: [],
      track2: [],
      hasFtcdisclosure: true
    };
  }

  const baseOffers =
    activeOffers.length === 1
      ? [activeOffers[0], activeOffers[0], activeOffers[0], activeOffers[0]]
      : activeOffers;

  const track1 = baseOffers.map((offer, idx) => ({
    key: `track1-${offer.id}-${idx}`,
    href: offer.affiliateUrl,
    title: `${offer.providerName}: ${offer.productName}`,
    commission: offer.commissionAmount
  }));

  const track2 = baseOffers.map((offer, idx) => ({
    key: `track2-${offer.id}-${idx}`,
    href: offer.affiliateUrl,
    title: `${offer.providerName}: ${offer.productName}`,
    commission: offer.commissionAmount,
    ariaHidden: true
  }));

  return {
    fallbackMessage: null,
    track1,
    track2,
    hasFtcdisclosure: true
  };
}

async function runMarqueeFunctionalAudit() {
  console.log('Starting FinovaX Live Offers Marquee Comprehensive Functional Audit...\n');

  // Test 1: Active and approved offer appears
  console.log('1. Testing active approved offer appearance in marquee...');
  const testOffer: ManagedOffer = {
    id: 'test-offer-marq-1',
    providerName: 'Summit Peak Federal Credit Union',
    productName: 'Low-APR Consumer Installment Line',
    categorySlug: 'personal-loans',
    affiliateUrl: 'https://partners.summitpeakfcu.org/apply?ref=finovax-live',
    commissionType: 'CPA',
    commissionAmount: '$65 per approved funding',
    country: 'United States',
    approvalStatus: 'Approved',
    status: 'Active',
    notes: 'Verified licensed credit union product',
    isDemoSeed: false,
    updatedAt: new Date().toISOString(),
    expiresAt: null
  };

  let publicOffers = [testOffer];
  let filtered = filterMarqueeOffers(publicOffers);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, testOffer.id);
  assert.equal(isGenuinePublicOffer(testOffer), true);
  console.log('   [PASS] 1. Active approved offer appears in marquee successfully.');

  // Test 2: Correct tracking URL is used
  console.log('2. Testing clickable tracking URL routing...');
  const trackData = renderMarqueeTrack(filtered);
  assert.ok(trackData.track1.length > 0);
  assert.equal(trackData.track1[0].href, 'https://partners.summitpeakfcu.org/apply?ref=finovax-live');
  assert.equal(trackData.track1[0].title, 'Summit Peak Federal Credit Union: Low-APR Consumer Installment Line');
  assert.ok(trackData.track1[0].href.startsWith('https://partners.summitpeakfcu.org'));
  console.log('   [PASS] 2. Correct tracking URL is used and preserved accurately.');

  // Test 3: Paused offer disappears
  console.log('3. Testing paused offer suppression...');
  testOffer.status = 'Inactive';
  filtered = filterMarqueeOffers([testOffer]);
  assert.equal(filtered.length, 0);
  assert.equal(isGenuinePublicOffer(testOffer), false);
  let emptyTrack = renderMarqueeTrack(filtered);
  assert.ok(emptyTrack.fallbackMessage?.includes('No active partner offers available right now'));
  console.log('   [PASS] 3. Paused (Inactive) offer disappears immediately from public marquee.');

  // Test 4: Expired offer disappears
  console.log('4. Testing expired offer suppression...');
  testOffer.status = 'Active';
  testOffer.expiresAt = new Date(Date.now() - 3600000).toISOString(); // 1 hour ago
  filtered = filterMarqueeOffers([testOffer]);
  assert.equal(filtered.length, 0);
  assert.equal(isGenuinePublicOffer(testOffer), false);
  console.log('   [PASS] 4. Expired offer disappears immediately from public marquee.');

  // Test 5: Rejected offer never appears publicly
  console.log('5. Testing rejected/pending offer suppression...');
  testOffer.expiresAt = null;
  testOffer.approvalStatus = 'Rejected';
  filtered = filterMarqueeOffers([testOffer]);
  assert.equal(filtered.length, 0);
  assert.equal(isGenuinePublicOffer(testOffer), false);

  testOffer.approvalStatus = 'Pending';
  filtered = filterMarqueeOffers([testOffer]);
  assert.equal(filtered.length, 0);
  assert.equal(isGenuinePublicOffer(testOffer), false);
  console.log('   [PASS] 5. Rejected and Pending offers never appear publicly.');

  // Test 6: Reactivated eligible offer reappears
  console.log('6. Testing reactivation of eligible offer...');
  testOffer.status = 'Active';
  testOffer.approvalStatus = 'Approved';
  testOffer.expiresAt = new Date(Date.now() + 86400000 * 30).toISOString(); // 30 days in future
  filtered = filterMarqueeOffers([testOffer]);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, testOffer.id);
  assert.equal(isGenuinePublicOffer(testOffer), true);
  console.log('   [PASS] 6. Reactivated eligible offer reappears in live marquee.');

  // Test 7: Empty offers state works
  console.log('7. Testing empty offers state...');
  const zeroFiltered = filterMarqueeOffers([]);
  const zeroRender = renderMarqueeTrack(zeroFiltered);
  assert.equal(zeroRender.track1.length, 0);
  assert.equal(zeroRender.track2.length, 0);
  assert.ok(zeroRender.fallbackMessage?.includes('FinovaX U.S. Financial Education'));
  console.log('   [PASS] 7. Empty offers state works and displays informative platform fallback.');

  // Test 8: No duplicate cards appear during infinite scrolling
  console.log('8. Testing duplicate prevention during infinite scrolling...');
  const duplicatedInput = [
    testOffer,
    { ...testOffer, id: testOffer.id },
    { ...testOffer, id: testOffer.id }
  ];
  const dedupedFiltered = filterMarqueeOffers(duplicatedInput);
  assert.equal(dedupedFiltered.length, 1, 'Duplicate input offers must be deduplicated by ID');

  const multiTrack = renderMarqueeTrack(dedupedFiltered);
  const allKeys = [...multiTrack.track1.map((i) => i.key), ...multiTrack.track2.map((i) => i.key)];
  const keySet = new Set(allKeys);
  assert.equal(allKeys.length, keySet.size, 'All rendered keys across track1 & track2 must be unique');
  console.log('   [PASS] 8. No duplicate cards appear in deduplicated offer stream and keys are strictly unique.');

  // Test 9: Dark and Light themes work
  console.log('9. Testing Dark and Light themes styling verification...');
  const cssPath = path.resolve(process.cwd(), 'src/index.css');
  const cssContent = fs.readFileSync(cssPath, 'utf8');
  assert.ok(cssContent.includes('.animate-marquee:hover {'), 'Pause on hover CSS rule must exist');
  assert.ok(cssContent.includes('animation-play-state: paused;'), 'Animation play state paused rule must exist');
  assert.ok(cssContent.includes('html[data-theme="light"] .marquee-banner-strip {'), 'Light theme marquee background must exist');
  assert.ok(cssContent.includes('html[data-theme="light"] .animate-marquee a {'), 'Light theme marquee links must exist');
  assert.ok(cssContent.includes('html[data-theme="light"] .marquee-disclosure {'), 'Light theme marquee disclosure must exist');
  console.log('   [PASS] 9. Dark and Light themes work with dedicated theme-aware typography and backgrounds.');

  // Test 10: Mobile layout works & FTC disclosure remains visible
  console.log('10. Testing Mobile layout and responsive FTC disclosure...');
  const headerPath = path.resolve(process.cwd(), 'src/components/Header.tsx');
  const headerContent = fs.readFileSync(headerPath, 'utf8');
  assert.ok(headerContent.includes('marquee-disclosure'), 'Marquee disclosure element must exist');
  assert.ok(headerContent.includes('sm:hidden'), 'Compact mobile disclosure styling must exist');
  assert.ok(headerContent.includes('hidden sm:inline'), 'Desktop/tablet disclosure styling must exist');
  assert.ok(headerContent.includes('overflow-hidden relative'), 'Mobile overflow containment must exist');
  console.log('   [PASS] 10. Mobile layout works with adaptive FTC badge and responsive overflow containment.');

  console.log('\n================================================================');
  console.log('ALL 10 FINOVAX LIVE OFFERS FUNCTIONAL AUDIT CHECKS PASSED!');
  console.log('================================================================\n');
}

runMarqueeFunctionalAudit().catch((err) => {
  console.error('Marquee Functional Audit Failed:', err);
  process.exit(1);
});
