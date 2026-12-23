import test from 'node:test';
import assert from 'node:assert/strict';
import { wardrobeSections, type UgItem, type UgLook } from './usage-groups.ts';

const order = ['Shirts', 'Pants', 'Shorts', 'Shoes'];
const it = (id: string, category: string): UgItem => ({ id, category });
const items = [
  it('wingtips', 'Shoes'), it('sandals', 'Shoes'), it('unworn-shoes', 'Shoes'),
  it('oxford', 'Shirts'), it('tee', 'Shirts'), it('cords', 'Pants'), it('shorts', 'Shorts'), it('cap', 'Hats'),
];
const look = (id: string, itemIds: string[], kept = true): UgLook => ({ id, scenarioId: 's', kept, itemIds });
const looks = [
  look('1', ['oxford', 'cords', 'wingtips', 'cap']),
  look('2', ['tee', 'shorts', 'sandals']),
  look('3', ['tee', 'cords', 'unworn-shoes'], false), // not kept yet
];

test('"Not in a kept look" first, then one group per category in app order', () => {
  const s = wardrobeSections({ shown: items, looks, order });
  assert.deepEqual(s.map((x) => x.name), ['Not in a kept look', 'Shirts', 'Pants', 'Shorts', 'Shoes', 'Hats']);
  assert.deepEqual(s[0].items.map((i) => i.id), ['unworn-shoes']);
  assert.deepEqual(s[4].items.map((i) => i.id), ['wingtips', 'sandals']);
  assert.equal(s.flatMap((x) => x.items).length, items.length); // every item once
  assert.ok(s.every((x) => x.items.length > 0));
});

test('empty groups never show', () => {
  const s = wardrobeSections({ shown: items.filter((i) => i.category === 'Shoes' && i.id !== 'unworn-shoes'), looks, order });
  assert.deepEqual(s.map((x) => x.name), ['Shoes']);
});
