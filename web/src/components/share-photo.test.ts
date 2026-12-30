import test from 'node:test';
import assert from 'node:assert/strict';
import { collageCells, shareName } from './share-photo.ts';

test('share file names are plain and end in .jpg', () => {
  assert.equal(shareName('Sophisticated Office Layering'), 'sophisticated-office-layering.jpg');
  assert.equal(shareName('Tee · Shorts · Sneakers'), 'tee-shorts-sneakers.jpg');
  assert.equal(shareName('   '), 'photo.jpg');
});

test('collage cells cover 1 to 4 items without overlap', () => {
  assert.equal(collageCells(1, 1000, 1000).length, 1);
  assert.deepEqual(collageCells(2, 1000, 1000, 0).map((c) => [c.x, c.y]), [[0, 0], [500, 0]]);
  assert.deepEqual(collageCells(4, 1000, 1000, 0).map((c) => [c.x, c.y]), [[0, 0], [500, 0], [0, 500], [500, 500]]);
  assert.equal(collageCells(6, 1000, 1000).length, 4);
});
