import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TRYON_FIX_TAGS,
  TRYON_FIX_TAG_TO_DIMENSION,
  classifyLinkCheck,
  extractStructuredPriceCents,
  priceBand,
  watchlistInputHash,
} from './telemetry-core.ts';

test('priceBand buckets prices cleanly', () => {
  assert.equal(priceBand(null), 'unknown');
  assert.equal(priceBand(1999), '<$25');
  assert.equal(priceBand(2500), '$25-$50');
  assert.equal(priceBand(6800), '$50-$100');
  assert.equal(priceBand(15000), '$100-$200');
  assert.equal(priceBand(25000), '$200+');
});

test('watchlistInputHash changes on judged fields and ignores order/casing', () => {
  const base = watchlistInputHash({
    priceCents: 9800,
    currency: 'usd',
    category: 'Shirts',
    layer: 'Base',
    color: 'Navy ',
    scenarioIds: ['sc-b', 'sc-a'],
  });
  const sameNormalized = watchlistInputHash({
    priceCents: 9800,
    currency: 'USD',
    category: 'Shirts',
    layer: 'Base',
    color: 'navy',
    scenarioIds: ['sc-a', 'sc-b', 'sc-a'],
  });
  const changedPrice = watchlistInputHash({
    priceCents: 11800,
    currency: 'USD',
    category: 'Shirts',
    layer: 'Base',
    color: 'Navy',
    scenarioIds: ['sc-a', 'sc-b'],
  });
  const changedScenario = watchlistInputHash({
    priceCents: 9800,
    currency: 'USD',
    category: 'Shirts',
    layer: 'Base',
    color: 'Navy',
    scenarioIds: ['sc-a'],
  });
  assert.equal(base, sameNormalized);
  assert.notEqual(base, changedPrice);
  assert.notEqual(base, changedScenario);
});

test('extractStructuredPriceCents and classifyLinkCheck classify all 5 link states', () => {
  assert.equal(extractStructuredPriceCents('product data: name: Tee; price: 68.50 USD'), 6850);
  assert.equal(extractStructuredPriceCents('no price here'), null);

  assert.equal(classifyLinkCheck('dead', 5000, '').result, 'dead');
  assert.equal(classifyLinkCheck('missing', 5000, '').result, 'dead');
  assert.equal(classifyLinkCheck('unverifiable', 5000, '').result, 'blocked');
  assert.equal(classifyLinkCheck('off_brand', 5000, '').result, 'wrong_product');
  assert.equal(classifyLinkCheck('not_product', 5000, '').result, 'wrong_product');
  assert.equal(classifyLinkCheck('ok', 5000, 'price: 75.00 USD').result, 'price_mismatch');
  assert.equal(classifyLinkCheck('ok', 5000, 'price: 51.00 USD').result, 'valid');
  assert.equal(classifyLinkCheck('ok', null, '').result, 'valid');
});

test('TRYON_FIX_TAGS map 1:1 to eval scorer dimensions', () => {
  assert.equal(TRYON_FIX_TAGS.length, 7);
  for (const tag of TRYON_FIX_TAGS) {
    assert.ok(TRYON_FIX_TAG_TO_DIMENSION[tag]?.length > 0, `missing dimension for ${tag}`);
  }
  assert.equal(TRYON_FIX_TAG_TO_DIMENSION['color wrong'], 'color');
  assert.equal(TRYON_FIX_TAG_TO_DIMENSION['print or pattern wrong'], 'pattern_or_print');
  assert.equal(TRYON_FIX_TAG_TO_DIMENSION['cut or fit wrong'], 'cut_and_fit');
  assert.equal(TRYON_FIX_TAG_TO_DIMENSION['person changed'], 'same_person');
  assert.equal(TRYON_FIX_TAG_TO_DIMENSION['item missing'], 'missing_or_added_items');
  assert.equal(TRYON_FIX_TAG_TO_DIMENSION['item added'], 'missing_or_added_items');
});
