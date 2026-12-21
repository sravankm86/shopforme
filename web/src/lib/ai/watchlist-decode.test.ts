import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeWatchlistLook } from './prompts.ts';

const p = {
  alias: new Map([['W', 'cand'], ['p1', 'tee'], ['p2', 'jeans'], ['p3', 'boots'], ['p4', 'cardigan'], ['p5', 'velvet-vest']]),
  scAlias: new Map([['s1', 'cold']]),
  layerById: new Map([['cand', 'Warm'], ['tee', 'Base'], ['jeans', 'Base'], ['boots', 'Shoes'], ['cardigan', 'Warm'], ['velvet-vest', 'Dress Jacket']]),
};

test('watchlist look roles come from each item layer, not the slot the model used', () => {
  const d = decodeWatchlistLook({ scenario: 's1', name: 'x', top: 'W', bottom: 'p2', setOrOnePiece: null, shoes: 'p3', warmLayer: 'p5' }, p);
  assert.deepEqual(d.items, [
    { itemId: 'cand', role: 'warm' },
    { itemId: 'jeans', role: 'base' },
    { itemId: 'boots', role: 'base' },
    { itemId: 'velvet-vest', role: 'base' },
  ]);
  assert.equal(d.scenarioId, 'cold');
});

test('codes with trailing labels still resolve, unknown names stay flagged, duplicates drop', () => {
  const d = decodeWatchlistLook({ scenario: 's1 Cold outdoors', name: 'x', top: 'p1 Navy tee', bottom: 'p2', setOrOnePiece: null, shoes: 'Some boots', warmLayer: 'p1' }, p);
  assert.deepEqual(d.items.map((e) => e.itemId), ['tee', 'jeans', 'unknown:Some boots']);
});
