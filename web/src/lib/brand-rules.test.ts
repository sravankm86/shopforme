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
