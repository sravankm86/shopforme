import test from 'node:test';
import assert from 'node:assert/strict';
import { clampOutfitName, OUTFIT_NAME_MAX } from './outfit-name.ts';

test('long outfit names are cut at a word to fit, short ones stay as they are', () => {
  const long = 'Casual 345 — Stockton Button Up (Deep Aubergine) · Slim Chino Pant (Stone) · Suede Derby Shoe (Taupe) · Leather Belt (Brown) · Watch';
  const c = clampOutfitName(long);
  assert.ok(c.length <= OUTFIT_NAME_MAX);
  assert.ok(c.endsWith('…'));
  assert.ok(long.startsWith(c.slice(0, -1)));
  assert.equal(clampOutfitName('  Office  look '), 'Office look');
});
