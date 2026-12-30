import test from 'node:test';
import assert from 'node:assert/strict';
import { checkedPrice, priceDropped, wasCents } from './price-watch.ts';

test('a kept item that got cheaper strikes the kept price', () => {
  const it = { priceCents: 3824, keptPriceCents: 4499, originalPriceCents: 5999, currency: 'USD' };
  assert.equal(priceDropped(it), true);
  assert.equal(wasCents(it), 4499);
});

test('no drop keeps the store was-price', () => {
  assert.equal(priceDropped({ priceCents: 4499, keptPriceCents: 4499, originalPriceCents: 5999, currency: 'USD' }), false);
  assert.equal(wasCents({ priceCents: 4499, keptPriceCents: 4499, originalPriceCents: 5999, currency: 'USD' }), 5999);
  assert.equal(wasCents({ priceCents: 4499, keptPriceCents: null, originalPriceCents: null, currency: 'USD' }), null);
});

test('a daily check saves only a believable new price', () => {
  const cur = { priceCents: 4499, currency: 'USD' };
  assert.equal(checkedPrice(cur, { priceCents: 3824, currency: 'USD' }), 3824);
  assert.equal(checkedPrice(cur, { priceCents: 5200, currency: '' }), 5200);
  assert.equal(checkedPrice(cur, { priceCents: 4499, currency: 'USD' }), null);
  assert.equal(checkedPrice(cur, { priceCents: 3824, currency: 'CAD' }), null);
  assert.equal(checkedPrice(cur, { priceCents: 3824, currency: 'USD', isBlocked: true }), null);
  assert.equal(checkedPrice(cur, { priceCents: null, currency: 'USD' }), null);
  assert.equal(checkedPrice(cur, { priceCents: 299, currency: 'USD' }), null);
  assert.equal(checkedPrice({ priceCents: null, currency: 'USD' }, { priceCents: 2500, currency: 'USD' }), 2500);
});
