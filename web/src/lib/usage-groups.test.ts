import test from 'node:test';
import assert from 'node:assert/strict';
import { nameGroup, occasionPhrase, wardrobeSections, type UgItem, type UgLook } from './usage-groups.ts';

const scenarios = [
  { id: 'cold', name: 'Cold, outdoors' },
  { id: 'hot', name: 'Hot, outing' },
  { id: 'party', name: 'Cold, house parties' },
];
const it = (id: string, category: string): UgItem => ({ id, category });
const items = [
  it('wingtips', 'Shoes'), it('sandals', 'Shoes'), it('sneakers', 'Shoes'), it('unworn-shoes', 'Shoes'),
  it('oxford', 'Shirts'), it('tee', 'Shirts'), it('cords', 'Pants'), it('shorts', 'Shorts'),
];
const look = (id: string, scenarioId: string, itemIds: string[], kept = true): UgLook => ({ id, scenarioId, kept, itemIds });
const looks = [
  look('1', 'cold', ['oxford', 'cords', 'wingtips']),
  look('2', 'cold', ['oxford', 'cords', 'wingtips']),
  look('3', 'party', ['oxford', 'cords', 'wingtips']),
  look('4', 'hot', ['tee', 'shorts', 'sandals']),
  look('5', 'hot', ['tee', 'shorts', 'sandals']),
  look('6', 'hot', ['tee', 'shorts', 'sneakers']),
  look('7', 'hot', ['tee', 'shorts', 'sandals']),
  look('8', 'hot', ['tee', 'shorts', 'sandals']),
  look('9', 'cold', ['tee', 'cords', 'unworn-shoes'], false), // not kept yet
];

test("names come from the person's own occasion names", () => {
  assert.equal(occasionPhrase('Cold, outdoors'), 'Cold outdoors');
  const keptBy = (id: string) => (id === 'a' ? [3, 0, 2] : [0, 0, 0]);
  assert.equal(nameGroup(['a'], keptBy, scenarios), 'Cold outdoors and cold house parties');
});

test('action groups come first, then groups by use; empty groups never show', () => {
  const s = wardrobeSections({ shown: items, all: items, looks, scenarios, repeatCap: 4, exempt: ['Shoes'] });
  assert.equal(s[0].name, 'Not in a kept look');
  assert.deepEqual(s[0].items.map((i) => i.id), ['unworn-shoes']);
  // Shoes repeat without limit, so the sandals are not "used the most".
  assert.equal(s[1].name, 'Used the most');
  assert.deepEqual(s[1].items.map((i) => i.id).sort(), ['shorts', 'tee']);
  const names = s.slice(2).map((x) => x.name);
  assert.ok(names.includes('Hot outing'));
  assert.ok(names.some((n) => n.startsWith('Cold outdoors')));
  assert.ok(s.every((x) => x.items.length > 0));
  // Every item shows once.
  assert.equal(s.flatMap((x) => x.items).length, items.length);
});

test('a category shows its own groups', () => {
  const shoes = items.filter((i) => i.category === 'Shoes');
  const s = wardrobeSections({ shown: shoes, all: items, looks, scenarios, repeatCap: 4, exempt: [], category: 'Shoes' });
  assert.deepEqual(s.map((x) => x.name), ['Not in a kept look', 'Used the most', 'Cold outdoors', 'Hot outing']);
  assert.deepEqual(s[1].items.map((i) => i.id), ['sandals']);
});
