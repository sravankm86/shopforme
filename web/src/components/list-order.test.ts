import test from 'node:test';
import assert from 'node:assert/strict';
import { byOrder, listOrder, moveKey } from './list-order.ts';

const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
const L = ['a', 'b', 'c', 'd'].map((id) => ({ id }));

test('no saved order keeps the list as it came', () => {
  assert.deepEqual(ids(byOrder(L, (x) => x.id, undefined)), ['a', 'b', 'c', 'd']);
  assert.deepEqual(ids(byOrder(L, (x) => x.id, [])), ['a', 'b', 'c', 'd']);
});

test('saved order sorts; new ids come first; gone ids are skipped', () => {
  assert.deepEqual(ids(byOrder(L, (x) => x.id, ['d', 'b', 'zz', 'a'])), ['c', 'd', 'b', 'a']);
});

test('moving down lands after the target, moving up lands before it', () => {
  assert.deepEqual(moveKey(['a', 'b', 'c', 'd'], 'a', 'c'), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveKey(['a', 'b', 'c', 'd'], 'd', 'b'), ['a', 'd', 'b', 'c']);
  assert.deepEqual(moveKey(['a', 'b'], 'a', 'a'), ['a', 'b']);
  assert.deepEqual(moveKey(['a', 'b'], 'x', 'a'), ['a', 'b']);
});

test('profile orders keep only lists of ids', () => {
  assert.deepEqual(listOrder({ order: { shop: ['a', 3, '', 'b'], wardrobe: 'x', outfits: ['o1'], other: ['z'] } }), { shop: ['a', 'b'], outfits: ['o1'] });
  assert.deepEqual(listOrder({}), {});
  assert.deepEqual(listOrder(null), {});
});
