import test from 'node:test';
import assert from 'node:assert/strict';
import { avoidedPick, brandRuleSub, brandRules, brandsFor } from './brand-rules.ts';

const saved = ['Uniqlo', { name: 'On Running', avoid: true, categories: ['Shoes'] }, { name: 'Nike', is_favourite: true, categories: ['Shoes'] }, { name: 'Zara' }];

test('old entries read as favourites for any item', () => {
  assert.deepEqual(brandRules(['Uniqlo', { name: 'Zara' }, { url: 'x' }]), [{ name: 'Uniqlo', avoid: false, categories: [] }, { name: 'Zara', avoid: false, categories: [] }]);
});

test('a shoe search keeps the shoe favourites and avoids On Running', () => {
  const r = brandsFor(brandRules(saved), 'Shoes');
  assert.deepEqual(r.favourite, ['Uniqlo', 'Nike', 'Zara']);
  assert.deepEqual(r.avoid, ['On Running']);
});

test('a shirt search ignores the shoe-only brands', () => {
  const r = brandsFor(brandRules(saved), 'Shirts');
  assert.deepEqual(r.favourite, ['Uniqlo', 'Zara']);
  assert.deepEqual(r.avoid, []);
});

test('a search with no item type lists the per-type brands separately', () => {
  const r = brandsFor(brandRules(saved), null);
  assert.deepEqual(r.favourite, ['Uniqlo', 'Zara']);
  assert.deepEqual(r.favouriteByType, ['Shoes: Nike']);
  assert.deepEqual(r.avoidByType, ['Shoes: On Running']);
});

test('picks from a brand to avoid are dropped only for that item type', () => {
  const rules = brandRules(saved);
  assert.equal(avoidedPick(rules, 'On', 'Shoes'), true);
  assert.equal(avoidedPick(rules, 'ON Running', 'Shoes'), true);
  assert.equal(avoidedPick(rules, 'On Running', 'Shirts'), false);
  assert.equal(avoidedPick(rules, 'Nike', 'Shoes'), false);
});

test('row text', () => {
  assert.equal(brandRuleSub({ name: 'On Running', avoid: true, categories: ['Shoes'] }), 'Avoid · Shoes');
  assert.equal(brandRuleSub({ name: 'Zara' }), 'Favourite · Any item');
});

test('owned items mark their brand and item type, and never overrule an avoid', async () => {
  const { withOwnedBrands } = await import('./brand-rules.ts');
  const saved = ['Zara', { name: 'On Running', avoid: true, categories: ['Shoes'] }, { name: 'Nike', is_favourite: true, categories: ['Shoes'] }];
  const out = withOwnedBrands(saved, [
    { brand: 'Zara', category: 'Shirts' }, { brand: 'ZARA', category: 'Pants' },
    { brand: 'On Running', category: 'Shoes' }, { brand: 'On Running', category: 'Shorts' },
    { brand: 'Nike', category: 'Shoes' }, { brand: 'Uniqlo', category: 'Sweaters' }, { brand: '', category: 'Shirts' },
  ]);
  assert.deepEqual(out, [
    { name: 'Zara', is_favourite: true, avoid: false, categories: ['Pants', 'Shirts'] },
    { name: 'On Running', avoid: true, categories: ['Shoes'] },
    { name: 'Nike', is_favourite: true, categories: ['Shoes'] },
    { name: 'On Running', is_favourite: true, avoid: false, categories: ['Shorts'] },
    { name: 'Uniqlo', is_favourite: true, avoid: false, categories: ['Sweaters'] },
  ]);
  assert.equal(withOwnedBrands(out, [{ brand: 'nike', category: 'Shoes' }]), out);
  assert.deepEqual(withOwnedBrands([{ name: 'COS', avoid: true }], [{ brand: 'COS', category: 'Shirts' }]), [{ name: 'COS', avoid: true }]);
});

test('an item from "On" adds no favourite when "On running" is avoided for shoes', async () => {
  const { withOwnedBrands } = await import('./brand-rules.ts');
  const saved = [{ name: 'On running', avoid: true, categories: ['Shoes'] }];
  assert.equal(withOwnedBrands(saved, [{ brand: 'On', category: 'Shoes' }]), saved);
  assert.deepEqual(withOwnedBrands(saved, [{ brand: 'On', category: 'Shorts' }]), [...saved, { name: 'On', is_favourite: true, avoid: false, categories: ['Shorts'] }]);
  assert.deepEqual(withOwnedBrands([{ name: 'On', avoid: true }], [{ brand: 'Onia', category: 'Shorts' }]), [{ name: 'On', avoid: true }, { name: 'Onia', is_favourite: true, avoid: false, categories: ['Shorts'] }]);
});
