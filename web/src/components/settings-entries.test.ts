import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { brandEntry, brandOk, budgetDraft, budgetEntry, budgetOk, budgetSub, budgetTitle, sizeEntry, sizeSub, brandDraft, sizeDraft } from './settings-entries.ts';

test('budget rows show the stored amount, which the old page left blank', () => {
  const e = { scope: 'Per item', category: null, currency: 'USD', max_price_cents: 20000 };
  assert.equal(budgetTitle(e), 'Each item');
  assert.equal(budgetSub(e, 'USD'), '$200 at most');
  assert.equal(budgetTitle({ scope: 'Annual', max_price_cents: 200000 }), 'Each year');
  assert.equal(budgetSub({ scope: 'Annual', max_price_cents: 200000 }, 'USD'), '$2,000 at most');
  assert.equal(budgetTitle({ scope: 'Per category', category: 'Shoes', max_price_cents: 6000 }), 'Shoes');
  assert.equal(budgetTitle({ scope: 'Per category', category: null }), 'Each category');
  // an entry the old page wrote, with max as text and no scope
  assert.deepEqual(budgetDraft({ category: 'Sweaters', max: '50' }), { scope: 'Per category', category: 'Sweaters', max: '50', notes: '' });
});

test('saving a budget keeps the shape the stylist reads and any field it does not know', () => {
  const old = { scope: 'Per category', category: null, currency: 'USD', max_price_cents: 50000, notes: 'Set once', extra: 1 };
  const next = budgetEntry({ ...budgetDraft(old), max: '450' }, 'USD', old);
  assert.deepEqual(next, { scope: 'Per category', category: null, currency: 'USD', max_price_cents: 45000, notes: 'Set once', extra: 1 });
  const fresh = budgetEntry({ scope: 'Per item', category: 'Shoes', max: '80', notes: '' }, 'INR');
  assert.deepEqual(fresh, { scope: 'Per item', currency: 'INR', max_price_cents: 8000, category: null });
  assert.equal(budgetOk({ scope: 'Per item', category: '', max: '0', notes: '' }), false);
  assert.equal(budgetOk({ scope: 'Per item', category: '', max: '12.5', notes: '' }), true);
});

test('sizes and brands save in the stored field names', () => {
  assert.deepEqual(sizeEntry({ ...sizeDraft(), category: 'Shirts', size: ' M ', fit: 'Slim', notes: '' }), { category: 'Shirts', size: 'M', fit_preference: 'Slim' });
  assert.equal(sizeSub({ category: 'Shirts', size: 'M', fit_preference: 'Slim' }), 'M · Slim');
  // a brand the old page saved with role instead of is_favourite
  assert.deepEqual(brandEntry(brandDraft({ name: 'Zara', role: 'favourite' }), { name: 'Zara', role: 'favourite' }), { name: 'Zara', is_favourite: true, avoid: false, categories: [] });
  assert.equal(brandOk({ name: 'COS', url: 'cos.com', notes: '', avoid: false, categories: [] }), false);
  assert.equal(brandOk({ name: 'COS', url: 'https://www.cos.com', notes: '', avoid: false, categories: [] }), true);
});

test('Settings pages use rows and full pages, not boxes inside boxes', () => {
  for (const f of ['SettingsModal.tsx', 'LearnedTasteSection.tsx']) {
    const src = readFileSync(new URL('./' + f, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /ui-panel|ui-button|bg-emerald/, f);
  }
});

test('a brand to avoid for shoes keeps its type, and the row says so', async () => {
  const { brandSub } = await import('./settings-entries.ts');
  const e = brandEntry({ ...brandDraft(), name: 'On Running', avoid: true, categories: ['Shoes'] });
  assert.deepEqual(e, { name: 'On Running', is_favourite: false, avoid: true, categories: ['Shoes'] });
  assert.equal(brandSub(e), 'Avoid · Shoes');
  assert.equal(brandSub({ name: 'Zara', is_favourite: true }), 'Favourite · Any item');
  assert.deepEqual(brandDraft(e).categories, ['Shoes']);
});
