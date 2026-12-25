import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeInspire, inspirePrompt } from './inspire.ts';

const items = [
  { id: 'a', name: 'White Oxford', category: 'Shirts', layer: 'Base', color: 'White' },
  { id: 'b', name: 'Navy Cords', category: 'Pants', layer: 'Base', color: 'Navy' },
  { id: 'c', name: 'Blue Oxford', category: 'Shirts', layer: 'Base', color: 'Blue' },
  { id: 'd', name: 'Navy Wingtips', category: 'Shoes', layer: 'Shoes', color: 'Navy' },
];

test('inspire prompt lists items by short codes and never asks about people', () => {
  const p = inspirePrompt(items);
  assert.match(p.prompt, /c1 White Oxford, White \(Shirts\)/);
  assert.match(p.prompt, /c4 Navy Wingtips/);
  assert.match(p.system, /Never describe a face/);
});
test('inspire decode maps codes to ids, keeps one item per kind and drops unknown codes', () => {
  const out = decodeInspire({ look: '  Navy  cords with a white shirt, smart. ', owned: ['C1', 'c3', 'c2', 'x9', 'c4'] }, items);
  assert.deepEqual(out.owned, ['a', 'b', 'd']);
  assert.equal(out.look, 'Navy cords with a white shirt, smart.');
});
test('inspire decode keeps the look to one short line', () => {
  assert.equal(decodeInspire({ look: 'x'.repeat(500), owned: [] }, items).look.length, 240);
});
