import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSliceTags, computePriceBand, explodeSliceKeys, sliceDimensionKey } from './slices.ts';

test('buildSliceTags canonicalizes dimensions and derives price_band from priceCents', () => {
  const tags = buildSliceTags({
    job: 'judge_watchlist',
    occasion: ' Work ',
    weather: 'Cold',
    category: 'Sweaters',
    layer: 'Warm',
    priceCents: 6800,
    patternType: 'plain',
    recommendation: 'Buy',
  });
  assert.deepEqual(tags, {
    job: 'judge_watchlist',
    occasion: 'Work',
    weather: 'Cold',
    category: 'Sweaters',
    layer: 'Warm',
    price_band: '$50-$100',
    pattern_type: 'plain',
    recommendation: 'Buy',
  });
});

test('buildSliceTags preserves explicit priceBand and trims blanks to null', () => {
  const tags = buildSliceTags({
    job: 'easy_intake',
    occasion: '   ',
    priceBand: '$25-$50',
  });
  assert.equal(tags.occasion, null);
  assert.equal(tags.price_band, '$25-$50');
  assert.equal(tags.weather, null);
  assert.equal(computePriceBand(null), 'unknown');
});

test('explodeSliceKeys produces deterministic keys for populated dimensions only', () => {
  const tags = buildSliceTags({
    job: 'generate_tryon',
    category: 'Shirts',
    patternType: 'print',
  });
  const keys = explodeSliceKeys(tags).map((e) => e.key);
  assert.deepEqual(keys, [
    sliceDimensionKey('generate_tryon', 'category', 'Shirts'),
    sliceDimensionKey('generate_tryon', 'pattern_type', 'print'),
  ]);
});
