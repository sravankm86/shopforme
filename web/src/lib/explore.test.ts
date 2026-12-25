import assert from 'node:assert/strict';
import test from 'node:test';
import { brandSizes, cleanLowest, lowestPricePrompt, nearDuplicate, type ExploreItem } from './explore.ts';

const it = (id: string, name: string, category: string, extra: Partial<ExploreItem> = {}): ExploreItem => ({ id, name, category, layer: 'Base', stage: 'owned', ...extra });
const watch = it('w', 'Sage Linen Shirt', 'Shirts', { stage: 'watchlist', color: 'Sage', brandName: 'Cos', sizeLabel: 'M' });
const owned = [it('a', 'Navy Cords', 'Pants', { color: 'Navy' }), it('b', 'Linen Shirt', 'Shirts', { color: 'White', brandName: 'COS', sizeLabel: 'L' }), it('c', 'Sage Polo', 'Shirts', { color: 'Sage', brandName: 'Cos', sizeLabel: 'L' }), it('d', 'Sage Linen Overshirt', 'Outerwear', { layer: 'Warm' })];

test('near duplicate is an owned item of the same kind sharing words', () => {
  assert.equal(nearDuplicate(watch, owned)?.id, 'b');
  assert.equal(nearDuplicate(it('x', 'Red Loafers', 'Shoes', { stage: 'watchlist' }), owned), null);
});
test('brand sizes list the sizes owned from that brand in that kind', () => {
  assert.deepEqual(brandSizes(watch, owned), ['L']);
  assert.deepEqual(brandSizes({ ...watch, brandName: '' }, owned), []);
});
test('lowest price keeps only an https page and a real price', () => {
  assert.deepEqual(cleanLowest({ found: true, price: 24.5, currency: 'USD', store: '', url: 'https://www.example.com/p/1?utm=x' }), { found: true, priceCents: 2450, currency: 'USD', store: 'example.com', url: 'https://www.example.com/p/1' });
  assert.equal(cleanLowest({ found: true, price: null, currency: 'usd', store: 'Shop', url: 'javascript:alert(1)' }).found, false);
  assert.equal(cleanLowest({ found: true, price: 10, currency: 'USD', store: 'Shop', url: 'http://x.com' }).url, null);
  assert.match(lowestPricePrompt({ ...watch, priceCents: 3900, currency: 'USD' }), /Cos, Sage Linen Shirt, Sage, size M/);
});
