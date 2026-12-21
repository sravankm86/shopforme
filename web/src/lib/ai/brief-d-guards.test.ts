import assert from 'node:assert/strict';
import test from 'node:test';
import {
  POLICY_BLOCK_PREFIX,
  candidateMatchesNoteConstraints,
  extractCheckableNoteConstraints,
  findMustPolicyConflict,
  formatBuildOutfitsDoneMessage,
  formatSavedSizes,
  inferProfileAudience,
  isPolicyBlockReason,
  isPulloverWarmLayer,
  isSizeOnlyClarification,
  isWrongAudiencePick,
  resolveSavedSizeForCategory,
} from './brief-d-guards.ts';
import { extractProductFacts, looksLikeBotBlock, productFactsFromHtml } from './page.ts';
import { isPortraitDimensions, readImageDimensions } from './image-dimensions.ts';
import {
  discoveryPromptV2,
  intakePromptV2,
  outfitPromptV2,
  watchlistPromptV2,
} from './prompts.ts';
import { filterWardrobeForUi } from '../wardrobe-filter.ts';
import { UPLOAD_PHOTO_ERROR, primaryMediaId, sortedMedia, uploadMediaFile } from '../../components/format.ts';
import type { GuardItem } from '../validation.ts';

// ── Item 1: Photo upload proxy & friendly error copy ────────────────────────

test('Item 1: uploadMediaFile posts FormData to /api/media/upload and hides raw Failed to fetch', async () => {
  const originalFetch = globalThis.fetch;
  try {
    // 1. Network failure returns friendly message instead of "Failed to fetch"
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    const file = new File([new Uint8Array([1, 2, 3])], 'shirt.jpg', { type: 'image/jpeg' });
    await assert.rejects(
      () => uploadMediaFile(file, 'item', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', true),
      (err: unknown) => err instanceof Error && err.message === UPLOAD_PHOTO_ERROR,
    );

    // 2. Success path sends multipart FormData directly to /api/media/upload (no direct R2 PUT)
    let capturedUrl = '';
    let capturedBody: unknown = null;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedBody = init?.body;
      return new Response(JSON.stringify({ media: { id: 'media-123' } }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const id = await uploadMediaFile(file, 'item', '00000000-0000-4000-8000-000000000001', undefined, true);
    assert.equal(id, 'media-123');
    assert.equal(capturedUrl, '/api/media/upload');
    assert.ok(capturedBody instanceof FormData);
    assert.equal((capturedBody as FormData).get('entityType'), 'item');
    assert.equal((capturedBody as FormData).get('isPrimary'), 'true');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// ── Item 2: Generate outfits user note hard instruction & code validator ────

test('Item 2: outfitPromptV2 puts USER NOTE (REQUIRED) next to anchor and code validator enforces dark denim + easy-off layers', () => {
  const scId = '00000000-0000-4000-8000-000000000010';
  const catalog: GuardItem[] = [
    { id: 'tee', stage: 'owned', status: 'Kept', category: 'Shirts', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: [scId], name: 'White Long-Sleeve Tee', color: 'White' },
    { id: 'jeans', stage: 'owned', status: 'Kept', category: 'Pants', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: [scId], name: 'Dark Wash Jeans', color: 'Dark Wash' },
    { id: 'twill', stage: 'owned', status: 'Kept', category: 'Pants', layer: 'Base', weatherMode: 'All', isRejected: false, scenarioIds: [scId], name: 'Olive Twill Pants', color: 'Olive' },
    { id: 'cardi', stage: 'owned', status: 'Kept', category: 'Sweaters', layer: 'Warm', weatherMode: 'Cold', isRejected: false, scenarioIds: [scId], name: 'Fox Cardigan', color: 'Navy' },
    { id: 'pullover', stage: 'owned', status: 'Kept', category: 'Sweaters', layer: 'Warm', weatherMode: 'Cold', isRejected: false, scenarioIds: [scId], name: 'Half Zip Sweater', color: 'Grey' },
    { id: 'shoes', stage: 'owned', status: 'Kept', category: 'Shoes', layer: 'Shoes', weatherMode: 'All', isRejected: false, scenarioIds: [scId], name: 'Navy Sneakers', color: 'Navy' },
  ];
  const note = 'Pair it with dark denim. Layers must come off easily indoors.';

  const built = outfitPromptV2(
    {
      guardItems: catalog,
      shortNameById: new Map(catalog.map((i) => [i.id, i.name ?? ''])),
      guardOutfits: [],
      scenarios: [{ id: scId, name: 'Cold outdoors', slug: 'cold-outdoors', weatherBand: 'Cold', brief: '', targetOutfits: 10, repeatCap: 3, isActive: true }],
      targetScenarioId: scId,
      repeatCapOverall: 5,
      repeatExemptCats: ['Shoes'],
      policies: [],
    },
    { count: 3, weather: 'Cold', anchorItemId: 'cardi', note },
  );

  // Note appears right after REQUIRED ANCHOR inside the scenario section
  const anchorIdx = built.prompt.indexOf('REQUIRED ANCHOR:');
  const noteIdx = built.prompt.indexOf('USER NOTE (REQUIRED):');
  assert.ok(anchorIdx > -1 && noteIdx > anchorIdx);
  assert.match(built.prompt, /overrides style preferences/i);
  assert.match(built.prompt, /Pair it with dark denim/);

  // Code constraint validator rejects twill pants and pullover sweaters, accepts dark wash jeans + cardigan
  const constraints = extractCheckableNoteConstraints(note, catalog);
  assert.equal(constraints.mustIncludeAll.length, 1);
  assert.ok(constraints.mustIncludeAll[0].itemIds.has('jeans'));
  assert.ok(!constraints.mustIncludeAll[0].itemIds.has('twill'));
  assert.ok(constraints.excludedIds.has('pullover'));
  assert.ok(!constraints.excludedIds.has('cardi'));

  const twillLook = { items: [{ itemId: 'tee', role: 'base' as const }, { itemId: 'twill', role: 'base' as const }, { itemId: 'shoes', role: 'base' as const }, { itemId: 'cardi', role: 'warm' as const }] };
  const denimLook = { items: [{ itemId: 'tee', role: 'base' as const }, { itemId: 'jeans', role: 'base' as const }, { itemId: 'shoes', role: 'base' as const }, { itemId: 'cardi', role: 'warm' as const }] };
  const pulloverLook = { items: [{ itemId: 'tee', role: 'base' as const }, { itemId: 'jeans', role: 'base' as const }, { itemId: 'shoes', role: 'base' as const }, { itemId: 'pullover', role: 'warm' as const }] };

  assert.equal(candidateMatchesNoteConstraints(twillLook, constraints).ok, false);
  assert.equal(candidateMatchesNoteConstraints(denimLook, constraints).ok, true);
  assert.equal(candidateMatchesNoteConstraints(pulloverLook, constraints).ok, false);
});

// ── Item 3: Find items audience & sizes + gender guard ──────────────────────

test('Item 3: inferProfileAudience + isWrongAudiencePick drops girls ruffle cardigan for a boy profile', () => {
  const boyAudience = inferProfileAudience(
    { profile: { gender: 'boy', age: 3 }, sizes: [{ category: 'Clothing', size: '3T' }, { category: 'Shoes', size: '10 W' }] },
    [],
  );
  assert.equal(boyAudience.gender, 'boy');
  assert.equal(boyAudience.label, 'a 3-year-old boy');
  assert.equal(formatSavedSizes([{ category: 'Clothing', size: '3T' }, { category: 'Shoes', size: '10 W' }]), 'Clothing: 3T, Shoes: 10 W');

  // Fallback inference from wardrobe URLs when profile metadata is sparse
  const inferredBoy = inferProfileAudience(
    { profile: {}, sizes: [{ category: 'Clothing', size: '3T' }] },
    [
      { name: 'Boy Striped Tee', productUrl: 'https://example.com/boys-striped-tee' },
      { name: 'Boy Chino Shorts', productUrl: 'https://example.com/boys-chino-shorts' },
    ],
  );
  assert.equal(inferredBoy.gender, 'boy');
  assert.equal(inferredBoy.label, 'a toddler boy');

  // Drops girls' pick for boy profile
  assert.equal(
    isWrongAudiencePick(
      { name: 'Ruffle Cuff Cardigan', productUrl: 'https://www.janieandjack.com/item/girls-ruffle-cuff-cardigan-100045.html' },
      'boy',
    ),
    true,
  );
  // Keeps valid boys' cardigan & dress shirt
  assert.equal(
    isWrongAudiencePick(
      { name: 'The Cable Knit Cardigan', productUrl: 'https://www.janieandjack.com/item/boys-cable-knit-cardigan-100099.html' },
      'boy',
    ),
    false,
  );
  assert.equal(
    isWrongAudiencePick({ name: 'Oxford Dress Shirt', productUrl: 'https://example.com/boys-oxford-shirt' }, 'boy'),
    false,
  );

  // Drops boys' pick for girl/women profile, without false-positive on "women"
  assert.equal(
    isWrongAudiencePick({ name: 'Boys Chino Pant', productUrl: 'https://example.com/boys-chino-pant' }, 'girl'),
    true,
  );
  assert.equal(
    isWrongAudiencePick({ name: "Women's Merino Cardigan", productUrl: 'https://example.com/womens-merino-cardigan' }, 'women'),
    false,
  );
});

// ── Item 4: Pullover must-policy conflict in Watchlist & Find ───────────────

test('Item 4: detects pullover conflict against easy-off must policy and keeps cardigans/jackets allowed', () => {
  const mustPolicies = [
    { kind: 'must', statement: 'Layers must come off easily indoors: use cardigans or zip-front jackets, no pullovers.' },
  ];

  assert.equal(isPulloverWarmLayer({ name: 'The Half Zip Sweater', category: 'Sweaters', layer: 'Warm' }), true);
  assert.equal(isPulloverWarmLayer({ name: 'Logo Pullover Hoodie', category: 'Sweaters', layer: 'Warm' }), true);
  assert.equal(isPulloverWarmLayer({ name: 'The Fox Cardigan', category: 'Sweaters', layer: 'Warm' }), false);
  assert.equal(isPulloverWarmLayer({ name: 'The Quilted Barn Jacket', category: 'Outerwear', layer: 'Warm' }), false);
  assert.equal(isPulloverWarmLayer({ name: 'Full-Zip Fleece Hoodie', category: 'Outerwear', layer: 'Warm' }), false);

  const conflict = findMustPolicyConflict(
    { name: 'The Half Zip Sweater', category: 'Sweaters', layer: 'Warm' },
    mustPolicies,
  );
  assert.equal(conflict, `${POLICY_BLOCK_PREFIX} it's a pullover.`);
  assert.equal(isPolicyBlockReason(conflict), true);
  assert.equal(isPolicyBlockReason('Discovery (Job 3): Nice warm layer'), false);

  assert.equal(
    findMustPolicyConflict({ name: 'The Quilted Barn Jacket', category: 'Outerwear', layer: 'Warm' }, mustPolicies),
    null,
  );

  // Watchlist prompt explicitly states repeat caps do not apply and picks cold-compatible scenarios
  const wp = watchlistPromptV2({
    target: {
      id: 'w1', brandName: 'Example', name: 'Quilted Barn Jacket', category: 'Outerwear', layer: 'Warm',
      color: 'Olive', priceCents: 2697, currency: 'USD', weatherMode: 'Cold', scenarioIds: [],
    },
    owned: [],
    policies: mustPolicies,
    scenarios: [
      { id: 's-home', name: 'At home', slug: 'home' },
      { id: 's-hot', name: 'Hot outing', slug: 'hot-outing' },
      { id: 's-cold', name: 'Cold outdoors', slug: 'cold-outdoors' },
    ],
  });
  assert.match(wp.system, /Repeat caps do NOT apply/i);
  assert.match(wp.prompt, /Cold outdoors/);
  assert.doesNotMatch(wp.prompt, /### s1 At home/);

  // Discovery prompt carries Must rules and never mentions gaps
  const dp = discoveryPromptV2({
    brands: ['Janie and Jack'],
    budgetRules: ['Under $50'],
    scenarioSlugs: ['cold-outdoors'],
    audience: 'a 3-year-old boy',
    sizes: 'Clothing: 3T',
    mustPolicies: ['Layers must come off easily: no pullovers.'],
    category: 'Sweaters',
    maxPriceCents: 5000,
  });
  assert.match(dp, /for a 3-year-old boy/);
  assert.match(dp, /Must rules/);
  assert.match(dp, /no pullovers/i);
  assert.doesNotMatch(dp, /\bgaps?\b/i);
});

// ── Items 5 & 9: HTML product image, price, was-price, stock, bot-block ─────

test('Items 5 & 9: extractProductFacts extracts image, sale price, was-price, stock, sizes, and bot-block state', () => {
  const html = `
    <html><head>
      <title>The Quilted Barn Jacket | Example Kids</title>
      <meta content="https://cdn.example.com/images/barn-jacket.jpg" property="og:image" />
      <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@type": "Product",
        "name": "The Quilted Barn Jacket",
        "brand": { "@type": "Brand", "name": "Example Kids" },
        "color": "Olive",
        "image": ["/img/barn-main.jpg"],
        "offers": {
          "@type": "AggregateOffer",
          "lowPrice": "26.97",
          "highPrice": "90.00",
          "priceCurrency": "USD",
          "availability": "https://schema.org/InStock"
        }
      }
      </script>
    </head><body><p>Was $90.00 Now $26.97</p></body></html>
  `;
  const facts = extractProductFacts(html, 'https://www.example.com/item/barn-jacket');
  assert.equal(facts.isBlocked, false);
  assert.equal(facts.priceCents, 2697);
  assert.equal(facts.originalPriceCents, 9000);
  assert.equal(facts.currency, 'USD');
  assert.equal(facts.availability, 'in_stock');
  assert.equal(facts.imageUrl, 'https://www.example.com/img/barn-main.jpg');
  assert.match(productFactsFromHtml(html, 'https://www.example.com/item/barn-jacket'), /price: 26\.97 USD/);

  // Out of stock detection
  const oosHtml = `
    <html><head><title>Half Zip Sweater</title>
      <meta property="og:image" content="https://cdn.example.com/half-zip.jpg" />
      <script type="application/ld+json">
        {"@type":"Product","name":"Half Zip Sweater","offers":{"price":27.99,"highPrice":79.00,"priceCurrency":"USD","availability":"https://schema.org/OutOfStock"}}
      </script>
    </head><body>Sold out</body></html>
  `;
  const oos = extractProductFacts(oosHtml, 'https://www.example.com/item/half-zip');
  assert.equal(oos.availability, 'out_of_stock');
  assert.equal(oos.priceCents, 2799);
  assert.equal(oos.originalPriceCents, 7900);
  assert.equal(oos.imageUrl, 'https://cdn.example.com/half-zip.jpg');

  // Bot block detection
  assert.equal(looksLikeBotBlock('<html><head><title>Access Denied</title></head><body>Denied</body></html>'), true);
  assert.equal(
    extractProductFacts('<html><head><title>Just a moment...</title></head><body>challenges.cloudflare.com</body></html>').isBlocked,
    true,
  );
});

// ── Item 6: Try-on portrait dimension detection ─────────────────────────────

test('Item 6: readImageDimensions detects portrait vs landscape PNG and JPEG buffers', () => {
  // Minimal 24-byte PNG header with IHDR width=768, height=1024 (3:4 portrait)
  const portraitPng = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(portraitPng, 0);
  portraitPng.writeUInt32BE(768, 16);
  portraitPng.writeUInt32BE(1024, 20);
  const pDim = readImageDimensions(portraitPng);
  assert.deepEqual(pDim, { width: 768, height: 1024 });
  assert.equal(isPortraitDimensions(pDim), true);

  // Landscape 16:9 PNG (1920x1080)
  const widePng = Buffer.from(portraitPng);
  widePng.writeUInt32BE(1920, 16);
  widePng.writeUInt32BE(1080, 20);
  const wDim = readImageDimensions(widePng);
  assert.deepEqual(wDim, { width: 1920, height: 1080 });
  assert.equal(isPortraitDimensions(wDim), false);

  // Minimal JPEG with SOF0 marker (width=600, height=800)
  const portraitJpg = Buffer.from([
    0xff, 0xd8, // SOI
    0xff, 0xc0, // SOF0
    0x00, 0x0b, // length
    0x08,       // precision
    0x03, 0x20, // height = 800
    0x02, 0x58, // width = 600
    0x03, 0x01, 0x11, 0x00,
    0xff, 0xd9, // EOI
  ]);
  assert.deepEqual(readImageDimensions(portraitJpg), { width: 600, height: 800 });
  assert.equal(isPortraitDimensions(readImageDimensions(portraitJpg)), true);
});

// ── Item 8: Build-outfits partial done toast formatting ─────────────────────

test('Item 8: formatBuildOutfitsDoneMessage explains why fewer outfits were made', () => {
  assert.equal(
    formatBuildOutfitsDoneMessage({
      createdCount: 2,
      requestedCount: 3,
      rejectedReasons: ['overall_cap:item-1:6>5'],
    }),
    'Made 2 of 3. Your repeat limits stopped the third.',
  );
  assert.equal(
    formatBuildOutfitsDoneMessage({
      createdCount: 3,
      requestedCount: 3,
      rejectedReasons: [],
    }),
    'Made 3 outfits.',
  );
});

// ── Item 12: Saved size prefill & store size-range mapping ──────────────────

test('Item 12: resolveSavedSizeForCategory maps saved sizes to store labels and clears size-only clarification', () => {
  const sizes = [
    { category: 'Clothing', size: '3T' },
    { category: 'Shoes', size: '10 W' },
  ];
  assert.equal(resolveSavedSizeForCategory(sizes, 'Outerwear'), '3T');
  assert.equal(resolveSavedSizeForCategory(sizes, 'Outerwear', ['18-24M', '2-3', '3-4', '4-5']), '3-4');
  assert.equal(resolveSavedSizeForCategory(sizes, 'Pants', ['2T', '3T', '4T']), '3T');
  assert.equal(resolveSavedSizeForCategory(sizes, 'Shoes'), '10 W');
  assert.equal(resolveSavedSizeForCategory(sizes, 'Accessories'), null);

  assert.equal(isSizeOnlyClarification('What size do you need?'), true);
  assert.equal(isSizeOnlyClarification('What kind of garment is this and what size?'), false);

  const p = intakePromptV2({
    stage: 'owned',
    rawInput: 'https://example.com/barn-jacket',
    pageSnippet: 'Quilted Barn Jacket',
    scenarios: [{ slug: 'cold', name: 'Cold' }],
    savedSizes: 'Clothing: 3T',
    availableSizes: ['2-3', '3-4', '4-5'],
  });
  assert.match(p.prompt, /Saved profile sizes: Clothing: 3T/);
  assert.match(p.prompt, /Store sizes listed on page: 2-3, 3-4, 4-5/);
});

// ── Item 13: Hiding watched item leaves retired outfits out of ?ui=2 ────────

test('Item 13: filterWardrobeForUi ?ui=2 excludes retired outfits and outfits referencing Passed items', () => {
  const payload = {
    items: [
      { id: 'owned-1', decision: null },
      { id: 'watch-passed', decision: 'Passed' },
    ],
    outfits: [
      { id: 'live-1', isRejected: false, isRetired: false, items: [{ itemId: 'owned-1' }] },
      { id: 'retired-1', isRejected: false, isRetired: true, items: [{ itemId: 'owned-1' }] },
      { id: 'linked-passed', isRejected: false, isRetired: false, items: [{ itemId: 'owned-1' }, { itemId: 'watch-passed' }] },
    ],
    insights: [],
  };
  const v2 = filterWardrobeForUi(payload, '2');
  assert.deepEqual(v2.items.map((i) => i.id), ['owned-1']);
  assert.deepEqual(v2.outfits.map((o) => o.id), ['live-1']);
});

// ── Item 10: Newest / sole primary try-on sorts first ───────────────────────

test('Item 10: primary try-on and newest generated media sort first', () => {
  const olderBase = { id: 'm1', isPrimary: false, isGenerated: true, sortOrder: 0, createdAt: '2026-12-21T10:00:00.000Z' };
  const newerFix = { id: 'm2', isPrimary: true, isGenerated: true, sortOrder: 1, createdAt: '2026-12-21T10:05:00.000Z' };
  const ordered = sortedMedia([olderBase, newerFix]);
  assert.equal(ordered[0].id, 'm2');
  assert.equal(primaryMediaId([olderBase, newerFix]), 'm2');

  // Even when two legacy records both have isPrimary: true, the newer fix still comes first
  const legacyOrdered = sortedMedia([{ ...olderBase, isPrimary: true }, newerFix]);
  assert.equal(legacyOrdered[0].id, 'm2');
  assert.equal(primaryMediaId([{ ...olderBase, isPrimary: true }, newerFix]), 'm2');
});
